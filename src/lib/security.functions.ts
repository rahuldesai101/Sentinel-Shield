import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { AiConfigSchema } from "@/lib/ai-provider.server";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { sanitizeForStorage } from "@/lib/pii.server";
import {
  aiJson,
  extractDomain,
  fetchDomainAge,
  fetchSslInfo,
  fileHeuristics,
  runHeuristics,
  heuristicSummary,
} from "@/lib/security.server";
import { redactError } from "@/lib/ai-provider.server";
import { graphPreCheck, graphExplanation, BLOCK_ACTIONS, shouldBroadcast, propagate } from "@/lib/scan-engine.server";
import { transcribeWav, spectralMarkers, vishingMarkers, acousticSummary } from "@/lib/audio.server";


/* ------------------------------------------------------------------ */
/* Stage A — create a pending job (fast, no LLM). Client renders this  */
/* immediately and then listens on realtime / calls the run function.  */
/* ------------------------------------------------------------------ */

export const startUrlScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ url: z.string().url().max(2048) }).parse(i))
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "url_scan");
    const safe = sanitizeForStorage(data.url, { fullLength: 2048 });
    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "url",
        input_preview: safe.preview,
        input_full: safe.full,
        is_spam: false,
        confidence: 0,
        category: "Pending",
        risk_level: "none",
        explanation: "Scan queued — analyzing domain age, TLS and reputation…",
        suspicious_phrases: [],
        suggested_actions: [],
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { scan_id: row!.id as string };
  });

export const startQrScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ payload: z.string().min(1).max(4096) }).parse(i))
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "qr_scan");
    const safe = sanitizeForStorage(data.payload, { fullLength: 5000 });
    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "image",
        input_preview: `QR: ${safe.preview.slice(0, 180)}`,
        input_full: safe.full,
        is_spam: false,
        confidence: 0,
        category: "Pending",
        risk_level: "none",
        explanation: "QR payload queued for analysis…",
        suspicious_phrases: [],
        suggested_actions: [],
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { scan_id: row!.id as string };
  });

export const startFileScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ name: z.string().min(1).max(300), size: z.number().int().nonnegative().max(20 * 1024 * 1024) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "file_scan");
    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "file",
        input_preview: `${data.name} (${(data.size / 1024).toFixed(1)} KB)`,
        input_full: null,
        is_spam: false,
        confidence: 0,
        category: "Pending",
        risk_level: "none",
        explanation: "Attachment queued for analysis…",
        suspicious_phrases: [],
        suggested_actions: [],
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { scan_id: row!.id as string };
  });

/* ------------------------------------------------------------------ */
/* Stage B — run the long work and settle the pending record.          */
/* ------------------------------------------------------------------ */

export const runUrlScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ scan_id: z.string().uuid(), url: z.string().url().max(2048), ai: AiConfigSchema }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const domain = extractDomain(data.url);
    try {
      // Stage 0 — community threat graph, before any network/LLM work.
      const { fp, blocking } = await graphPreCheck(context.supabase, data.url, [domain], [data.url]);

      const [age, ssl] = await Promise.all([fetchDomainAge(domain), fetchSslInfo(data.url)]);
      const heur = runHeuristics(data.url, "url");

      let ai: any;
      if (blocking) {
        ai = {
          trust_score: Math.max(0, 100 - Math.round(Number(blocking.threat_score))),
          verdict: "dangerous",
          risk_level: blocking.risk_level,
          reasons: [graphExplanation(blocking)],
          red_flags: [`Community signature: ${blocking.category}`, ...heur.phrases],
          recommendations: BLOCK_ACTIONS,
        };
      } else if (heur.decisive) {
        ai = {
          trust_score: 0,
          verdict: "dangerous",
          risk_level: heur.decisive.risk_level,
          reasons: [heur.decisive.explanation],
          red_flags: heur.phrases,
          recommendations: ["Do not open this link", "Report it to the impersonated brand"],
        };
      } else {
        ai = await aiJson(
          `URL: ${data.url}\nDomain: ${domain}\nDomain created: ${age.createdAt ?? "unknown"} (${age.ageDays ?? "?"} days old)\nHTTPS: ${ssl.https}\nReachable: ${ssl.reachable}\nStatus: ${ssl.status ?? "n/a"}\n\n--- STAGE 1 HEURISTIC METADATA ---\n${heuristicSummary(heur, "url")}\n\nReturn ONLY JSON: {"trust_score":0-100,"verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","reasons":[string],"red_flags":[string],"recommendations":[string]}`,
          "You are a URL reputation analyst and stage 2 of a hybrid pipeline. Stage 1 static heuristics are supplied as metadata — weigh them heavily but decide yourself. Evaluate domain age (new domains <90 days are risky), HTTPS, TLD, look-alike/typosquat patterns, brand impersonation, and known scam patterns. Respond with valid JSON only.",
          data.ai,
        );
      }

      const trust = Math.max(0, Math.min(100, Number(ai.trust_score) || 0));
      const isSpam = ai.verdict !== "safe";
      const riskLevel = String(ai.risk_level || "low");
      const category = isSpam ? "Malicious URL" : "Safe";
      const redFlags = [...new Set([...(Array.isArray(ai.red_flags) ? ai.red_flags.map(String) : []), ...heur.phrases])];

      await context.supabase
        .from("scan_history")
        .update({
          is_spam: isSpam,
          confidence: trust,
          category,
          risk_level: riskLevel,
          explanation: (Array.isArray(ai.reasons) ? ai.reasons.join(" ") : String(ai.reasons || "")).slice(0, 2000),
          suspicious_phrases: redFlags,
          suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
          status: "complete",
          error_message: null,
          threat_hash: fp.content,
          blocked_by_graph: !!blocking,
        })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);

      const verdictShape = { is_spam: isSpam, confidence: trust, category, risk_level: riskLevel };
      if (!blocking && shouldBroadcast({ ...verdictShape, explanation: "", suspicious_phrases: [], suggested_actions: [], engine: "hybrid" })) {
        await propagate(context.supabase, fp, { ...verdictShape, explanation: "", suspicious_phrases: [], suggested_actions: [], engine: "hybrid" });
      }

      return {
        scan_id: data.scan_id,
        url: data.url,
        domain,
        domain_created_at: age.createdAt,
        domain_age_days: age.ageDays,
        https: ssl.https,
        reachable: ssl.reachable,
        http_status: ssl.status,
        server: ssl.server,
        trust_score: trust,
        verdict: String(ai.verdict || "suspicious"),
        risk_level: riskLevel,
        category,
        is_spam: isSpam,
        reasons: Array.isArray(ai.reasons) ? ai.reasons : [],
        red_flags: redFlags,
        recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
        engine: blocking ? "threat-graph" : heur.decisive ? "heuristics" : "hybrid",
        source: blocking ? "community_threat_graph" : "live_analysis",
        threat_hash: fp.content,
        graph_hit: blocking,
      };
    } catch (err) {
      const e = redactError(err);
      await context.supabase
        .from("scan_history")
        .update({ status: "failed", category: "Failed", explanation: e.message.slice(0, 500), error_message: e.message.slice(0, 500) })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);
      throw e;
    }
  });


export const runQrScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ scan_id: z.string().uuid(), payload: z.string().min(1).max(4096), ai: AiConfigSchema }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const payload = data.payload.trim();
    try {
      const isUrl = /^https?:\/\//i.test(payload);

      // Stage 0 — hash the decoded QR payload against the community graph first.
      const qrDomain = isUrl ? extractDomain(payload) : "";
      const { fp, blocking } = await graphPreCheck(
        context.supabase,
        payload,
        qrDomain ? [qrDomain] : [],
        isUrl ? [payload] : [],
      );

      let urlAnalysis: any = null;
      if (isUrl) {
        const [age, ssl] = await Promise.all([fetchDomainAge(qrDomain), fetchSslInfo(payload)]);
        urlAnalysis = { domain: qrDomain, ...age, ...ssl };
      }
      const heur = runHeuristics(payload, "qr");

      let ai: any;
      if (blocking) {
        ai = {
          payload_type: isUrl ? "url" : "text",
          verdict: "dangerous",
          risk_level: blocking.risk_level,
          confidence: Math.round(Number(blocking.threat_score)),
          explanation: graphExplanation(blocking),
          red_flags: [`Community signature: ${blocking.category}`, ...heur.phrases],
          recommendations: BLOCK_ACTIONS,
        };
      } else if (heur.decisive) {
        ai = {
          payload_type: isUrl ? "url" : "text",
          verdict: "dangerous",
          risk_level: heur.decisive.risk_level,
          confidence: 100,
          explanation: heur.decisive.explanation,
          red_flags: heur.phrases,
          recommendations: ["Do not open this QR destination", "Delete or discard the code"],
        };
      } else {
        ai = await aiJson(
          `QR code payload:\n${payload}\n\n${urlAnalysis ? `URL context: domain=${urlAnalysis.domain}, ageDays=${urlAnalysis.ageDays ?? "?"}, https=${urlAnalysis.https}, reachable=${urlAnalysis.reachable}` : "This is not a URL — could be text, contact, wifi, upi, crypto address, etc."}\n\n--- STAGE 1 HEURISTIC METADATA ---\n${heuristicSummary(heur, "qr")}\n\nReturn ONLY JSON: {"payload_type":"url|text|wifi|contact|upi|crypto|other","verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","confidence":0-100,"explanation":string,"red_flags":[string],"recommendations":[string]}`,
          "You analyze QR-code payloads for phishing, malicious redirects, fake payment requests, and social engineering. Stage 1 static heuristics are supplied as metadata. Respond with valid JSON only.",
          data.ai,
        );
      }

      const confidence = Math.max(0, Math.min(100, Number(ai.confidence) || 0));
      const isSpam = ai.verdict !== "safe";
      const riskLevel = String(ai.risk_level || "low");
      const category = isSpam ? "Malicious URL" : "Safe";
      const redFlags = [...new Set([...(Array.isArray(ai.red_flags) ? ai.red_flags.map(String) : []), ...heur.phrases])];

      await context.supabase
        .from("scan_history")
        .update({
          is_spam: isSpam,
          confidence,
          category,
          risk_level: riskLevel,
          explanation: String(ai.explanation || "").slice(0, 2000),
          suspicious_phrases: redFlags,
          suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
          status: "complete",
          error_message: null,
          threat_hash: fp.content,
          blocked_by_graph: !!blocking,
        })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);

      const verdict = { is_spam: isSpam, confidence, category, risk_level: riskLevel, explanation: "", suspicious_phrases: [], suggested_actions: [], engine: "hybrid" as const };
      if (!blocking && shouldBroadcast(verdict)) await propagate(context.supabase, fp, verdict);

      return {
        scan_id: data.scan_id,
        payload,
        payload_type: String(ai.payload_type || (isUrl ? "url" : "text")),
        is_url: isUrl,
        url_info: urlAnalysis,
        verdict: String(ai.verdict || "suspicious"),
        risk_level: riskLevel,
        category,
        is_spam: isSpam,
        confidence,
        explanation: String(ai.explanation || ""),
        red_flags: redFlags,
        recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
        engine: blocking ? "threat-graph" : heur.decisive ? "heuristics" : "hybrid",
        source: blocking ? "community_threat_graph" : "live_analysis",
        threat_hash: fp.content,
        graph_hit: blocking,
      };

    } catch (err) {
      const e = redactError(err);
      await context.supabase
        .from("scan_history")
        .update({ status: "failed", category: "Failed", explanation: e.message.slice(0, 500), error_message: e.message.slice(0, 500) })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);
      throw e;
    }
  });

export const runFileScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        scan_id: z.string().uuid(),
        name: z.string().min(1).max(300),
        size: z.number().int().nonnegative().max(20 * 1024 * 1024),
        mime: z.string().max(200).optional(),
        text_sample: z.string().max(20000).optional(),
        ai: AiConfigSchema,
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    try {
      const { ext, flags, baseRisk, decisive } = fileHeuristics(data.name, data.size);
      const sampleHeur = data.text_sample ? runHeuristics(data.text_sample, "file") : null;
      const allHeurFlags = [...new Set([...flags, ...(sampleHeur?.phrases ?? [])])];

      // Stage 0 — fingerprint the file name + text sample against the graph.
      const { fp, blocking } = await graphPreCheck(
        context.supabase,
        data.text_sample ? `${data.name}\n${data.text_sample}` : data.name,
        sampleHeur?.domains ?? [],
        sampleHeur?.urls ?? [],
      );

      let ai: any;
      if (blocking) {
        ai = {
          verdict: "dangerous",
          risk_level: blocking.risk_level,
          confidence: Math.round(Number(blocking.threat_score)),
          category: blocking.category,
          explanation: graphExplanation(blocking),
          red_flags: [`Community signature: ${blocking.category}`, ...allHeurFlags],
          recommendations: BLOCK_ACTIONS,
        };
      } else if (decisive) {
        ai = {
          verdict: "dangerous",
          risk_level: baseRisk,
          confidence: 100,
          category: "Suspicious Attachment",
          explanation: `Static rules blocked this file without an AI review: ${flags.join("; ")}. Executable and double-extension attachments are a primary malware delivery vector.`,
          red_flags: allHeurFlags,
          recommendations: ["Do not open or run this file", "Delete it immediately", "Report the sender"],
        };
      } else {
        ai = await aiJson(
          `File name: ${data.name}\nSize: ${data.size} bytes\nMIME: ${data.mime ?? "unknown"}\nExtension: .${ext}\n\n--- STAGE 1 HEURISTIC METADATA ---\nFile flags: ${JSON.stringify(flags)}\nBase risk: ${baseRisk}\n${sampleHeur ? heuristicSummary(sampleHeur, "file") : ""}\n${data.text_sample ? `\nText sample (first 20KB):\n${data.text_sample}` : ""}\n\nReturn ONLY JSON: {"verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","confidence":0-100,"category":string,"explanation":string,"red_flags":[string],"recommendations":[string]}`,
          "You are a malware and phishing-attachment analyst and stage 2 of a hybrid pipeline. Assess based on file type, name patterns (double extensions, urgency keywords, invoice/payslip/receipt lures), size, supplied static heuristics, and any text sample (macros, obfuscated links, credential-harvesting). Respond with valid JSON only.",
          data.ai,
        );
      }

      const confidence = Math.max(0, Math.min(100, Number(ai.confidence) || 0));
      const verdict = String(ai.verdict || "suspicious");
      const isSpam = verdict !== "safe";
      const riskLevel = String(ai.risk_level || baseRisk);
      const allFlags = [...new Set([...(Array.isArray(ai.red_flags) ? ai.red_flags.map(String) : []), ...allHeurFlags])];
      const category = String(ai.category || (isSpam ? "Suspicious Attachment" : "Safe"));
      const safeSample = data.text_sample ? sanitizeForStorage(data.text_sample).full : null;

      await context.supabase
        .from("scan_history")
        .update({
          input_full: safeSample,
          is_spam: isSpam,
          confidence,
          category,
          risk_level: riskLevel,
          explanation: String(ai.explanation || "").slice(0, 2000),
          suspicious_phrases: allFlags,
          suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
          status: "complete",
          error_message: null,
          threat_hash: fp.content,
          blocked_by_graph: !!blocking,
        })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);

      const shape = { is_spam: isSpam, confidence, category, risk_level: riskLevel, explanation: "", suspicious_phrases: [], suggested_actions: [], engine: "hybrid" as const };
      if (!blocking && shouldBroadcast(shape)) await propagate(context.supabase, fp, shape);

      return {
        scan_id: data.scan_id,
        name: data.name,
        size: data.size,
        mime: data.mime ?? null,
        extension: ext,
        verdict,
        risk_level: riskLevel,
        confidence,
        category,
        is_spam: isSpam,
        explanation: String(ai.explanation || ""),
        red_flags: allFlags,
        recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
        engine: blocking ? "threat-graph" : decisive ? "heuristics" : "hybrid",
        source: blocking ? "community_threat_graph" : "live_analysis",
        threat_hash: fp.content,
        graph_hit: blocking,
      };

    } catch (err) {
      const e = redactError(err);
      await context.supabase
        .from("scan_history")
        .update({ status: "failed", category: "Failed", explanation: e.message.slice(0, 500), error_message: e.message.slice(0, 500) })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);
      throw e;
    }
  });

/* ------------------------------------------------------------------ */
/* Voice deepfake & vishing sniffer                                    */
/* ------------------------------------------------------------------ */

export const startVoiceScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ name: z.string().min(1).max(300), seconds: z.number().nonnegative().max(600) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "voice_scan");
    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "audio",
        input_preview: `${data.name} (${data.seconds.toFixed(1)}s audio)`,
        input_full: null,
        is_spam: false,
        confidence: 0,
        category: "Pending",
        risk_level: "none",
        explanation: "Audio queued — transcribing and running spectrographic checks…",
        suspicious_phrases: [],
        suggested_actions: [],
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { scan_id: row!.id as string };
  });

const AcousticsSchema = z.object({
  duration_seconds: z.number(),
  source_sample_rate: z.number().optional(),
  channels: z.number().optional(),
  centroid_hz_mean: z.number(),
  centroid_hz_std: z.number(),
  flatness_mean: z.number(),
  flatness_std: z.number(),
  spectral_cutoff_hz: z.number(),
  high_band_ratio: z.number(),
  noise_floor_db: z.number(),
  rms_jitter: z.number(),
  dynamic_range_db: z.number(),
  pause_count: z.number(),
  pause_mean_ms: z.number(),
  pause_regularity: z.number(),
  speech_ratio: z.number(),
  anomaly_ratio: z.number(),
});

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Stage B for voice: transcribes the (already downsampled, client-side) WAV,
 * fuses deterministic spectrographic + vishing-language markers with an LLM
 * review, and settles the pending scan record.
 */
export const analyzeAudioStream = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        scan_id: z.string().uuid(),
        name: z.string().min(1).max(300),
        wav_base64: z.string().min(64).max(9_000_000),
        acoustics: AcousticsSchema,
        ai: AiConfigSchema,
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    try {
      const wav = decodeBase64(data.wav_base64);
      const [{ text: transcript, engine: sttEngine }] = await Promise.all([
        transcribeWav(wav, data.ai),
      ]);

      const spectral = spectralMarkers(data.acoustics);
      const vishing = vishingMarkers(transcript);

      const ai = await aiJson(
        `Caller audio analysis request.\n\n--- TRANSCRIPT (${transcript.length} chars) ---\n${transcript.slice(0, 8000) || "(no intelligible speech detected)"}\n\n--- STAGE 1 SPECTROGRAPHIC METADATA ---\n${acousticSummary(data.acoustics)}\nDeterministic synthetic-speech score: ${spectral.synthetic_score}/100\nDetected acoustic artefacts: ${JSON.stringify(spectral.markers)}\n\n--- STAGE 1 LINGUISTIC MARKERS ---\nDeterministic vishing pressure score: ${vishing.urgency_score}/100\nMatched social-engineering patterns: ${JSON.stringify(vishing.phrases)}\n\nReturn ONLY JSON: {"verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","confidence":0-100,"deepfake_likelihood":0-100,"category":string,"explanation":string,"red_flags":[string],"impersonated_entity":string,"recommendations":[string]}`,
        "You are a voice-fraud analyst: you detect AI voice cloning (deepfakes) and vishing (voice phishing) in phone-call recordings and voicemails. You are stage 2 of a hybrid pipeline — deterministic spectrographic and linguistic markers are supplied as metadata; weigh them heavily but reach your own verdict. Consider synthetic cadence, vocoder artefacts, urgency and extortion language, authority impersonation, payment coercion and credential/OTP solicitation. category should be one of: Voice Deepfake, Vishing, Extortion Call, Impersonation, Robocall Spam, Safe. Respond with valid JSON only.",
        data.ai,
      );

      const deepfake = Math.max(0, Math.min(100, Number(ai.deepfake_likelihood) ?? 0));
      const confidence = Math.max(0, Math.min(100, Number(ai.confidence) || 0));
      const verdict = String(ai.verdict || "suspicious");
      const isSpam = verdict !== "safe";
      const riskLevel = String(ai.risk_level || "low");
      const category = String(ai.category || (isSpam ? "Vishing" : "Safe"));
      const redFlags = [
        ...new Set([
          ...(Array.isArray(ai.red_flags) ? ai.red_flags.map(String) : []),
          ...spectral.markers,
          ...vishing.phrases,
        ]),
      ];
      const safeTranscript = transcript ? sanitizeForStorage(transcript, { fullLength: 8000 }) : null;

      await context.supabase
        .from("scan_history")
        .update({
          input_preview: `${data.name} · ${data.acoustics.duration_seconds}s · ${(safeTranscript?.preview ?? "no speech detected").slice(0, 160)}`,
          input_full: safeTranscript?.full ?? null,
          is_spam: isSpam,
          confidence,
          category,
          risk_level: riskLevel,
          explanation: String(ai.explanation || "").slice(0, 2000),
          suspicious_phrases: redFlags,
          suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
          status: "complete",
          error_message: null,
        })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);

      return {
        scan_id: data.scan_id,
        name: data.name,
        transcript,
        stt_engine: sttEngine,
        verdict,
        risk_level: riskLevel,
        confidence,
        category,
        deepfake_likelihood: deepfake,
        synthetic_score: spectral.synthetic_score,
        urgency_score: vishing.urgency_score,
        acoustic_markers: spectral.markers,
        language_markers: vishing.phrases,
        impersonated_entity: String(ai.impersonated_entity || ""),
        explanation: String(ai.explanation || ""),
        red_flags: redFlags,
        recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
        acoustics: data.acoustics,
      };
    } catch (err) {
      const e = redactError(err);
      await context.supabase
        .from("scan_history")
        .update({ status: "failed", category: "Failed", explanation: e.message.slice(0, 500), error_message: e.message.slice(0, 500) })
        .eq("id", data.scan_id)
        .eq("user_id", context.userId);
      throw e;
    }
  });
