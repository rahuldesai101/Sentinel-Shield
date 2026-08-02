import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { AiConfigSchema, redactError, safeLog } from "@/lib/ai-provider.server";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { sanitizeForStorage } from "@/lib/pii.server";
import { detect, shouldBroadcast, propagate, type AiResult } from "@/lib/scan-engine.server";
import type { HeuristicReport } from "@/lib/heuristics.server";
import type { ThreatFingerprints, GraphHit } from "@/lib/threat-graph.server";
import { stageCounterPayload, listCounterPayloads } from "@/lib/honeypot.server";

const SCAN_INPUT = z.object({
  content: z.string().min(1).max(50000),
  input_type: z.enum(["text", "email", "sms", "url", "file", "image"]).default("text"),
  ai: AiConfigSchema,
});

export const analyzeContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SCAN_INPUT.parse(input))
  .handler(async ({ data, context }) => {
    // Rate limit BEFORE any LLM work happens.
    await enforceRateLimit(context.supabase, "scan");

    let result: AiResult;
    let heur: HeuristicReport;
    let fp: ThreatFingerprints;
    let graphHit: GraphHit | null;
    try {
      const out = await detect(context.supabase, data.content, data.input_type, data.ai);
      result = out.result;
      heur = out.heur;
      fp = out.fp;
      graphHit = out.graphHit;
    } catch (err) {
      throw redactError(err);
    }

    // PII sanitization before persistence.
    const safe = sanitizeForStorage(data.content);
    if (safe.redactions.length) {
      safeLog.info(`[pii] redacted ${safe.redactions.join(",")} before persisting scan`);
    }

    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: data.input_type,
        input_preview: safe.preview,
        input_full: safe.full,
        is_spam: result.is_spam,
        confidence: result.confidence,
        category: result.category,
        risk_level: result.risk_level,
        explanation: result.explanation,
        suspicious_phrases: result.suspicious_phrases,
        suggested_actions: result.suggested_actions,
        status: "complete",
        threat_hash: fp.content,
        blocked_by_graph: !!graphHit,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    // Broadcast critical verdicts to the shared index (best-effort, never fatal).
    if (!graphHit && shouldBroadcast(result)) {
      await propagate(context.supabase, fp, result);
    }

    return {
      ...row,
      engine: graphHit ? "threat-graph" : result.engine,
      source: graphHit ? "community_threat_graph" : "live_analysis",
      heuristic_score: heur.score,
      pii_redacted: safe.redactions,
      graph_hit: graphHit,
    };

  });

export const listScans = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("scan_history")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const deleteScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("scan_history").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const clearScans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.from("scan_history").delete().eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("scan_history")
      .select("is_spam, confidence, category, risk_level, created_at, status, is_false_positive")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/* ---------------- Feedback loop ---------------- */

const FEEDBACK_INPUT = z.object({
  id: z.string().uuid(),
  is_false_positive: z.boolean().nullable(),
  comments: z.string().trim().max(1000).optional(),
});

export const submitScanFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => FEEDBACK_INPUT.parse(input))
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "feedback");

    // Comments are free text from the user — sanitize before storing.
    const comments = data.comments ? sanitizeForStorage(data.comments, { fullLength: 1000 }).full : null;

    const { data: row, error } = await context.supabase
      .from("scan_history")
      .update({
        is_false_positive: data.is_false_positive,
        feedback_comments: comments,
        feedback_at: data.is_false_positive === null && !comments ? null : new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    // Consensus: user feedback nudges the shared signature score.
    if (row?.threat_hash && data.is_false_positive != null) {
      await context.supabase.rpc("vote_threat", {
        _hash: row.threat_hash,
        _vote: data.is_false_positive ? "false_positive" : "confirm",
      });
    }
    return row;
  });

/* ---------------- Community threat graph ---------------- */

export const getThreatGraphEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ hash: z.string().min(16).max(128) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("global_threat_graph")
      .select("*")
      .eq("pattern_hash", data.hash)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return rows;
  });

export const voteOnThreat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ hash: z.string().min(16).max(128), vote: z.enum(["confirm", "false_positive"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "feedback");
    const { data: row, error } = await context.supabase.rpc("vote_threat", {
      _hash: data.hash,
      _vote: data.vote,
    });
    if (error) throw new Error(error.message);
    return row;
  });

export const listTopThreats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("global_threat_graph")
      .select("*")
      .order("threat_score", { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/* ---------------- Active defense ---------------- */

export const deployCounterPayload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        scanId: z.string().uuid(),
        strategy: z.enum(["form_spam", "canary_link"]),
        origin: z.string().url().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "feedback");
    return stageCounterPayload(
      context.supabase,
      context.userId,
      data.scanId,
      data.strategy,
      data.origin ?? "https://sentinal-shield.lovable.app",
    );
  });

export const getCounterPayloads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ scanId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => listCounterPayloads(context.supabase, data.scanId));
