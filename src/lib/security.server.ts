// Server-only helpers for the URL / QR / attachment analysis pipeline.
import { generateText } from "ai";
import {
  resolveAiSdkChain,
  redactError,
  safeLog,
  type AiConfigInput,
} from "@/lib/ai-provider.server";
import { runHeuristics, heuristicSummary, type HeuristicReport } from "@/lib/heuristics.server";

const AI_TIMEOUT_MS = 45_000;

/** JSON-returning LLM call with automatic Groq → Lovable Gateway fallback. */
export async function aiJson(prompt: string, system: string, ai?: AiConfigInput): Promise<any> {
  const chain = resolveAiSdkChain(ai);
  let lastError: Error | null = null;

  for (let i = 0; i < chain.length; i++) {
    const { provider, model, kind } = chain[i]!;
    try {
      const { text } = await generateText({
        model: provider(model),
        system,
        prompt,
        abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("AI returned no JSON");
      return JSON.parse(match[0]);
    } catch (err) {
      lastError = redactError(err);
      if (i < chain.length - 1) {
        safeLog.warn(`[ai] ${kind} failed (${lastError.message}); falling back to ${chain[i + 1]!.kind}.`);
        continue;
      }
      throw lastError;
    }
  }
  throw lastError ?? new Error("AI request failed");
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0]!.replace(/^www\./, "");
  }
}

export async function fetchDomainAge(domain: string): Promise<{ createdAt: string | null; ageDays: number | null }> {
  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`, {
      headers: { Accept: "application/rdap+json" },
      signal: AbortSignal.timeout(8000),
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

export async function fetchSslInfo(url: string): Promise<{ https: boolean; reachable: boolean; status: number | null; server: string | null }> {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return { https: false, reachable: false, status: null, server: null };
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(6000) });
    return { https: true, reachable: true, status: res.status, server: res.headers.get("server") };
  } catch {
    return { https: url.startsWith("https://"), reachable: false, status: null, server: null };
  }
}

/* ---------------- Attachment heuristics ---------------- */

export const RISKY_EXT = ["exe","scr","bat","cmd","com","pif","vbs","vbe","js","jse","jar","msi","ps1","apk","dll","hta","reg","lnk","iso","img"];
export const MACRO_EXT = ["docm","xlsm","pptm","dotm","xltm","xlsb"];
export const ARCHIVE_EXT = ["zip","rar","7z","tar","gz"];
export const DOC_EXT = ["pdf","doc","docx","xls","xlsx","ppt","pptx","rtf","odt"];

export function extFromName(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function fileHeuristics(name: string, size: number) {
  const ext = extFromName(name);
  const doubleExt = /\.(pdf|doc|jpg|png|txt|xls|ppt)\.[a-z0-9]{2,5}$/i.test(name);
  const flags: string[] = [];
  let baseRisk: "none" | "low" | "medium" | "high" | "critical" = "low";
  let decisive = false;

  if (RISKY_EXT.includes(ext)) { flags.push(`Executable file type: .${ext}`); baseRisk = "critical"; decisive = true; }
  else if (MACRO_EXT.includes(ext)) { flags.push(`Macro-enabled document: .${ext}`); baseRisk = "high"; }
  else if (ARCHIVE_EXT.includes(ext)) { flags.push(`Archive file (.${ext}) — contents cannot be inspected without extraction`); baseRisk = "medium"; }
  else if (DOC_EXT.includes(ext)) { baseRisk = "low"; }
  if (doubleExt) { flags.push("Double extension detected — likely disguised executable"); baseRisk = "critical"; decisive = true; }
  if (size < 1024 && RISKY_EXT.includes(ext)) flags.push("Unusually small executable");

  return { ext, flags, baseRisk, decisive };
}

export { runHeuristics, heuristicSummary };
export type { HeuristicReport };
