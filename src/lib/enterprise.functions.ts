import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { AiConfigSchema } from "@/lib/ai-provider.server";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { aiJson } from "@/lib/security.server";
import { redactError } from "@/lib/ai-provider.server";

/* ------------------------------------------------------------------ */
/* Organizations & membership                                          */
/* ------------------------------------------------------------------ */

export const listMyOrgs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: memberships, error } = await context.supabase
      .from("org_memberships")
      .select("role, org_id, organizations(id, name, slug, owner_id, created_at)")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (memberships ?? [])
      .filter((m: any) => m.organizations)
      .map((m: any) => ({
        id: m.organizations.id as string,
        name: m.organizations.name as string,
        slug: m.organizations.slug as string,
        role: m.role as "admin" | "member",
        is_owner: m.organizations.owner_id === context.userId,
      }));
  });

export const createOrg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ name: z.string().trim().min(2).max(120) }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: org, error } = await context.supabase.rpc("create_organization", { _name: data.name });
    if (error) throw new Error(error.message);
    return org as { id: string; name: string; slug: string };
  });

export const listOrgMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ org_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("org_memberships")
      .select("id, user_id, role, display_name, created_at")
      .eq("org_id", data.org_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: any) => ({
      id: r.id as string,
      user_id: r.user_id as string,
      role: r.role as "admin" | "member",
      display_name: (r.display_name as string | null) ?? null,
      is_you: r.user_id === context.userId,
      created_at: r.created_at as string,
    }));
  });

/**
 * Adds an existing Sentinel account to the workspace. Requires org-admin —
 * verified through the caller's own RLS-scoped client BEFORE any privileged
 * directory lookup runs.
 */
export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      org_id: z.string().uuid(),
      email: z.string().trim().email().max(255),
      role: z.enum(["admin", "member"]).default("member"),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("is_org_admin", { _org: data.org_id });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Only workspace admins can add members.");

    const target = data.email.toLowerCase();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let userId: string | null = null;
    let displayName: string | null = null;
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data: list, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error(error.message);
      const hit = list.users.find((u) => (u.email ?? "").toLowerCase() === target);
      if (hit) {
        userId = hit.id;
        displayName = (hit.user_metadata?.["full_name"] as string) || (hit.email ?? null);
      }
      if (list.users.length < 200) break;
    }
    if (!userId) throw new Error("No Sentinel account uses that email address yet — ask them to sign up first.");

    const { error } = await context.supabase
      .from("org_memberships")
      .upsert(
        { org_id: data.org_id, user_id: userId, role: data.role, display_name: displayName },
        { onConflict: "org_id,user_id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true, display_name: displayName ?? target };
  });

export const removeMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ membership_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("org_memberships").delete().eq("id", data.membership_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Attack vectors observed in this tenant's own scan history           */
/* ------------------------------------------------------------------ */

export const listAttackVectors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: rows, error } = await context.supabase
      .from("scan_history")
      .select("category, risk_level, input_preview, suspicious_phrases, created_at")
      .eq("is_spam", true)
      .eq("status", "complete")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);

    const byCategory = new Map<string, { category: string; count: number; phrases: Set<string>; last_seen: string; worst: string }>();
    const order = ["none", "low", "medium", "high", "critical"];
    for (const r of rows ?? []) {
      const key = String(r.category || "Other");
      const cur = byCategory.get(key) ?? { category: key, count: 0, phrases: new Set<string>(), last_seen: r.created_at as string, worst: "low" };
      cur.count += 1;
      for (const p of (Array.isArray(r.suspicious_phrases) ? r.suspicious_phrases : []).slice(0, 4)) cur.phrases.add(String(p));
      if (order.indexOf(String(r.risk_level)) > order.indexOf(cur.worst)) cur.worst = String(r.risk_level);
      byCategory.set(key, cur);
    }
    return [...byCategory.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((v) => ({ category: v.category, count: v.count, worst_risk: v.worst, last_seen: v.last_seen, phrases: [...v.phrases].slice(0, 8) }));
  });

/* ------------------------------------------------------------------ */
/* Simulation engine                                                   */
/* ------------------------------------------------------------------ */

export const generateSimulation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      org_id: z.string().uuid(),
      vector_category: z.string().min(2).max(80),
      vector_phrases: z.array(z.string().max(200)).max(12).default([]),
      channel: z.enum(["email", "sms", "voice", "chat"]).default("email"),
      difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
      ai: AiConfigSchema,
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, "simulation");

    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("is_org_admin", { _org: data.org_id });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Only workspace admins can create simulations.");

    try {
      const ai = await aiJson(
        `Build ONE training-only phishing simulation for an internal security-awareness drill.\n\nChannel: ${data.channel}\nDifficulty: ${data.difficulty}\nObserved attack vector to model: ${data.vector_category}\nIndicators seen in real traffic: ${JSON.stringify(data.vector_phrases)}\n\nRules: the message must be entirely fictional and harmless. Never include a real, resolvable URL, domain, phone number, email address, attachment, tracking pixel, or working credential — use obvious placeholders such as "portal.example-internal.test". Never include instructions that would work against a real system.\n\nReturn ONLY JSON: {"name":string,"sender_label":string,"subject":string,"body":string,"lure_label":string,"red_flags":[string],"micro_lesson":{"headline":string,"why_it_worked":string,"tells":[string],"do_instead":[string],"quiz":{"question":string,"options":[string,string,string],"answer_index":0}}}`,
        "You are a security-awareness training designer. You author realistic but completely inert phishing simulations used to train employees. Everything you produce is fictional, contains no live infrastructure, and is paired with a short micro-lesson that teaches the specific tells. Respond with valid JSON only.",
        data.ai,
      );

      const lesson = ai.micro_lesson ?? {};
      const { data: row, error } = await context.supabase
        .from("simulations")
        .insert({
          org_id: data.org_id,
          created_by: context.userId,
          name: String(ai.name || `${data.vector_category} drill`).slice(0, 160),
          channel: data.channel,
          difficulty: data.difficulty,
          vector_category: data.vector_category.slice(0, 80),
          sender_label: String(ai.sender_label || "IT Helpdesk").slice(0, 120),
          subject: String(ai.subject || "").slice(0, 300),
          body: String(ai.body || "").slice(0, 4000),
          lure_label: String(ai.lure_label || "Review now").slice(0, 80),
          red_flags: Array.isArray(ai.red_flags) ? ai.red_flags.map(String).slice(0, 12) : [],
          micro_lesson: {
            headline: String(lesson.headline || "What gave it away"),
            why_it_worked: String(lesson.why_it_worked || ""),
            tells: Array.isArray(lesson.tells) ? lesson.tells.map(String).slice(0, 8) : [],
            do_instead: Array.isArray(lesson.do_instead) ? lesson.do_instead.map(String).slice(0, 8) : [],
            quiz: lesson.quiz && Array.isArray(lesson.quiz.options)
              ? {
                  question: String(lesson.quiz.question || ""),
                  options: lesson.quiz.options.map(String).slice(0, 4),
                  answer_index: Math.max(0, Math.min(3, Number(lesson.quiz.answer_index) || 0)),
                }
              : null,
          },
          status: "draft",
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return row;
    } catch (err) {
      throw redactError(err);
    }
  });

export const listSimulations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ org_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const [{ data: sims, error }, { data: events, error: evErr }, { count: memberCount }] = await Promise.all([
      context.supabase.from("simulations").select("*").eq("org_id", data.org_id).order("created_at", { ascending: false }).limit(50),
      context.supabase.from("simulation_events").select("simulation_id, user_id, event_type").eq("org_id", data.org_id),
      context.supabase.from("org_memberships").select("id", { count: "exact", head: true }).eq("org_id", data.org_id),
    ]);
    if (error) throw new Error(error.message);
    if (evErr) throw new Error(evErr.message);

    const stats = new Map<string, { delivered: number; opened: number; clicked: number; reported: number; mine: string[] }>();
    for (const e of events ?? []) {
      const s = stats.get(e.simulation_id as string) ?? { delivered: 0, opened: 0, clicked: 0, reported: 0, mine: [] };
      const t = e.event_type as "delivered" | "opened" | "clicked" | "reported";
      s[t] += 1;
      if (e.user_id === context.userId) s.mine.push(t);
      stats.set(e.simulation_id as string, s);
    }

    return {
      member_count: memberCount ?? 0,
      simulations: (sims ?? []).map((s: any) => ({
        ...s,
        stats: stats.get(s.id) ?? { delivered: 0, opened: 0, clicked: 0, reported: 0, mine: [] },
      })),
    };
  });

export const setSimulationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ simulation_id: z.string().uuid(), status: z.enum(["draft", "active", "closed"]) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("simulations").update({ status: data.status }).eq("id", data.simulation_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteSimulation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ simulation_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("simulations").delete().eq("id", data.simulation_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Records an employee interaction with a drill. Idempotent per (drill, user, event). */
export const recordSimulationEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      simulation_id: z.string().uuid(),
      org_id: z.string().uuid(),
      event_type: z.enum(["delivered", "opened", "clicked", "reported"]),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("simulation_events").upsert(
      {
        simulation_id: data.simulation_id,
        org_id: data.org_id,
        user_id: context.userId,
        event_type: data.event_type,
      },
      { onConflict: "simulation_id,user_id,event_type", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
