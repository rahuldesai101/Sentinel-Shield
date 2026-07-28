import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText } from "ai";
import { AiConfigSchema, resolveAiSdkProvider, type AiConfigInput } from "@/lib/ai-provider.server";

async function aiJson(prompt: string, system: string, ai?: AiConfigInput): Promise<any> {
  const { provider, model } = resolveAiSdkProvider(ai);
  const { text } = await generateText({
    model: provider(model),
    system,
    prompt,
  });
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("AI returned no JSON");
  return JSON.parse(match[0]);
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "");
  }
}

// ---------- URL Reputation ----------

async function fetchDomainAge(domain: string): Promise<{ createdAt: string | null; ageDays: number | null }> {
  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`, {
      headers: { Accept: "application/rdap+json" },
    });
    if (!res.ok) return { createdAt: null, ageDays: null };
    const data: any = await res.json();
    const event = (data.events || []).find((e: any) => e.eventAction === "registration");
    if (!event?.eventDate) return { createdAt: null, ageDays: null };
    const created = new Date(event.eventDate);
    const ageDays = Math.floor((Date.now() - created.getTime()) / 86400000);
    return { createdAt: event.eventDate, ageDays };
  } catch {
    return { createdAt: null, ageDays: null };
  }
}

async function fetchSslInfo(url: string): Promise<{ https: boolean; reachable: boolean; status: number | null; server: string | null }> {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return { https: false, reachable: false, status: null, server: null };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
    clearTimeout(timeout);
    return { https: true, reachable: true, status: res.status, server: res.headers.get("server") };
  } catch {
    return { https: url.startsWith("https://"), reachable: false, status: null, server: null };
  }
}

export const analyzeUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ url: z.string().url().max(2048), ai: AiConfigSchema }).parse(i))
  .handler(async ({ data, context }) => {
    const domain = extractDomain(data.url);
    const [age, ssl] = await Promise.all([fetchDomainAge(domain), fetchSslInfo(data.url)]);

    const ai = await aiJson(
      `URL: ${data.url}\nDomain: ${domain}\nDomain created: ${age.createdAt ?? "unknown"} (${age.ageDays ?? "?"} days old)\nHTTPS: ${ssl.https}\nReachable: ${ssl.reachable}\nStatus: ${ssl.status ?? "n/a"}\n\nReturn ONLY JSON: {"trust_score":0-100,"verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","reasons":[string],"red_flags":[string],"recommendations":[string]}`,
      "You are a URL reputation analyst. Evaluate domain age (new domains <90 days are risky), HTTPS, TLD, look-alike/typosquat patterns, brand impersonation, and known scam patterns. Respond with valid JSON only.",
      data.ai
    );

    const trust = Math.max(0, Math.min(100, Number(ai.trust_score) || 0));
    const isSpam = ai.verdict !== "safe";

    const { data: row } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "url",
        input_preview: data.url.slice(0, 200),
        input_full: data.url,
        is_spam: isSpam,
        confidence: trust,
        category: isSpam ? "Malicious URL" : "Safe",
        risk_level: String(ai.risk_level || "low"),
        explanation: (Array.isArray(ai.reasons) ? ai.reasons.join(" ") : String(ai.reasons || "")).slice(0, 2000),
        suspicious_phrases: Array.isArray(ai.red_flags) ? ai.red_flags : [],
        suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      })
      .select()
      .single();

    return {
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
      risk_level: String(ai.risk_level || "low"),
      reasons: Array.isArray(ai.reasons) ? ai.reasons : [],
      red_flags: Array.isArray(ai.red_flags) ? ai.red_flags : [],
      recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      scan_id: row?.id,
    };
  });

// ---------- QR Code Shield ----------

export const analyzeQrPayload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ payload: z.string().min(1).max(4096), ai: AiConfigSchema }).parse(i))
  .handler(async ({ data, context }) => {
    const payload = data.payload.trim();
    const isUrl = /^https?:\/\//i.test(payload);
    let urlAnalysis: any = null;
    if (isUrl) {
      const domain = extractDomain(payload);
      const [age, ssl] = await Promise.all([fetchDomainAge(domain), fetchSslInfo(payload)]);
      urlAnalysis = { domain, ...age, ...ssl };
    }

    const ai = await aiJson(
      `QR code payload:\n${payload}\n\n${urlAnalysis ? `URL context: domain=${urlAnalysis.domain}, ageDays=${urlAnalysis.ageDays ?? "?"}, https=${urlAnalysis.https}, reachable=${urlAnalysis.reachable}` : "This is not a URL — could be text, contact, wifi, upi, crypto address, etc."}\n\nReturn ONLY JSON: {"payload_type":"url|text|wifi|contact|upi|crypto|other","verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","confidence":0-100,"explanation":string,"red_flags":[string],"recommendations":[string]}`,
      "You analyze QR-code payloads for phishing, malicious redirects, fake payment requests, and social engineering. Respond with valid JSON only.",
      data.ai
    );

    const confidence = Math.max(0, Math.min(100, Number(ai.confidence) || 0));
    const isSpam = ai.verdict !== "safe";

    const { data: row } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "image",
        input_preview: `QR: ${payload.slice(0, 180)}`,
        input_full: payload.slice(0, 5000),
        is_spam: isSpam,
        confidence,
        category: isSpam ? "Malicious URL" : "Safe",
        risk_level: String(ai.risk_level || "low"),
        explanation: String(ai.explanation || "").slice(0, 2000),
        suspicious_phrases: Array.isArray(ai.red_flags) ? ai.red_flags : [],
        suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      })
      .select()
      .single();

    return {
      payload,
      payload_type: String(ai.payload_type || (isUrl ? "url" : "text")),
      is_url: isUrl,
      url_info: urlAnalysis,
      verdict: String(ai.verdict || "suspicious"),
      risk_level: String(ai.risk_level || "low"),
      confidence,
      explanation: String(ai.explanation || ""),
      red_flags: Array.isArray(ai.red_flags) ? ai.red_flags : [],
      recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      scan_id: row?.id,
    };
  });

// ---------- Attachment / File Analysis ----------

const RISKY_EXT = ["exe","scr","bat","cmd","com","pif","vbs","vbe","js","jse","jar","msi","ps1","apk","dll","hta","reg","lnk","iso","img"];
const MACRO_EXT = ["docm","xlsm","pptm","dotm","xltm","xlsb"];
const ARCHIVE_EXT = ["zip","rar","7z","tar","gz"];
const DOC_EXT = ["pdf","doc","docx","xls","xlsx","ppt","pptx","rtf","odt"];

function extFromName(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export const analyzeAttachment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      name: z.string().min(1).max(300),
      size: z.number().int().nonnegative().max(20 * 1024 * 1024),
      mime: z.string().max(200).optional(),
      text_sample: z.string().max(20000).optional(),
      ai: AiConfigSchema,
    }).parse(i)
  )
  .handler(async ({ data, context }) => {
    const ext = extFromName(data.name);
    const doubleExt = /\.(pdf|doc|jpg|png|txt|xls|ppt)\.[a-z0-9]{2,5}$/i.test(data.name);
    const flags: string[] = [];
    let baseRisk: "none" | "low" | "medium" | "high" | "critical" = "low";

    if (RISKY_EXT.includes(ext)) { flags.push(`Executable file type: .${ext}`); baseRisk = "critical"; }
    else if (MACRO_EXT.includes(ext)) { flags.push(`Macro-enabled document: .${ext}`); baseRisk = "high"; }
    else if (ARCHIVE_EXT.includes(ext)) { flags.push(`Archive file (.${ext}) — contents cannot be inspected without extraction`); baseRisk = "medium"; }
    else if (DOC_EXT.includes(ext)) { baseRisk = "low"; }
    if (doubleExt) { flags.push("Double extension detected — likely disguised executable"); baseRisk = "critical"; }
    if (data.size < 1024 && RISKY_EXT.includes(ext)) flags.push("Unusually small executable");

    const ai = await aiJson(
      `File name: ${data.name}\nSize: ${data.size} bytes\nMIME: ${data.mime ?? "unknown"}\nExtension: .${ext}\nHeuristic flags: ${JSON.stringify(flags)}\nBase risk: ${baseRisk}\n${data.text_sample ? `\nText sample (first 20KB):\n${data.text_sample}` : ""}\n\nReturn ONLY JSON: {"verdict":"safe|suspicious|dangerous","risk_level":"none|low|medium|high|critical","confidence":0-100,"category":string,"explanation":string,"red_flags":[string],"recommendations":[string]}`,
      "You are a malware and phishing-attachment analyst. Assess based on file type, name patterns (double extensions, urgency keywords, invoice/payslip/receipt lures), size, and any provided text sample (looking for macros, obfuscated links, credential-harvesting). Respond with valid JSON only.",
      data.ai
    );

    const confidence = Math.max(0, Math.min(100, Number(ai.confidence) || 0));
    const verdict = String(ai.verdict || "suspicious");
    const isSpam = verdict !== "safe";
    const riskLevel = String(ai.risk_level || baseRisk);
    const allFlags = [...new Set([...(Array.isArray(ai.red_flags) ? ai.red_flags.map(String) : []), ...flags])];

    const { data: row } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: "file",
        input_preview: `${data.name} (${(data.size / 1024).toFixed(1)} KB)`,
        input_full: (data.text_sample ?? "").slice(0, 10000),
        is_spam: isSpam,
        confidence,
        category: String(ai.category || (isSpam ? "Suspicious Attachment" : "Safe")),
        risk_level: riskLevel,
        explanation: String(ai.explanation || "").slice(0, 2000),
        suspicious_phrases: allFlags,
        suggested_actions: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      })
      .select()
      .single();

    return {
      name: data.name,
      size: data.size,
      mime: data.mime ?? null,
      extension: ext,
      verdict,
      risk_level: riskLevel,
      confidence,
      category: String(ai.category || (isSpam ? "Suspicious Attachment" : "Safe")),
      explanation: String(ai.explanation || ""),
      red_flags: allFlags,
      recommendations: Array.isArray(ai.recommendations) ? ai.recommendations : [],
      scan_id: row?.id,
    };
  });
