// Hybrid detection engine.
// Stage 0: community threat graph (hash lookup, no LLM)
// Stage 1: deterministic static heuristics
// Stage 2: LLM classification enriched with stage-0/1 metadata

import type { SupabaseClient } from "@supabase/supabase-js";
import { chatCompletion, type AiConfigInput } from "@/lib/ai-provider.server";
import { runHeuristics, heuristicSummary, type HeuristicReport } from "@/lib/heuristics.server";
import { fingerprint, lookupGraph, strongestHit, broadcast, type ThreatFingerprints, type GraphHit } from "@/lib/threat-graph.server";

export const SYSTEM_PROMPT = `You are Sentinel, an expert spam/scam/fraud detection engine. Analyze the user-supplied content and classify it.

You are stage 2 of a hybrid pipeline. Stage 1 already ran deterministic static heuristics (regex rules, phishing blacklists, domain reputation) and its findings are provided to you as METADATA. Treat that metadata as high-confidence evidence, but make the final call yourself: heuristics can produce false positives on legitimate marketing or transactional messages.

Detect ALL types of spam and malicious content including:
Email Spam, SMS Spam, Scam Messages, Phishing, Fraudulent Content, Fake Job Offers, Investment Scams, Crypto Scams, Lottery Scams, Banking Scams, Fake Giveaways, Social Media Spam, Spam Comments, Spam Reviews, Malicious URLs, Fake Customer Support, Spam Ads, AI-generated Scams, Suspicious Attachments.

Respond ONLY with valid JSON matching this schema:
{
  "is_spam": boolean,
  "confidence": number (0-100),
  "category": string (one of: "Safe", "Email Spam", "SMS Spam", "Phishing", "Scam", "Fake Job Offer", "Investment Scam", "Crypto Scam", "Lottery Scam", "Banking Scam", "Fake Giveaway", "Social Media Spam", "Malicious URL", "Fake Support", "Spam Advertisement", "AI-Generated Scam", "Other Spam"),
  "risk_level": string (one of: "none", "low", "medium", "high", "critical"),
  "explanation": string (2-4 sentence plain-English reasoning),
  "suspicious_phrases": string[] (exact phrases from the content that look suspicious, or []),
  "suggested_actions": string[] (short user-facing actions like "Do not click any links", "Report to your bank")
}`;

export interface AiResult {
  is_spam: boolean;
  confidence: number;
  category: string;
  risk_level: string;
  explanation: string;
  suspicious_phrases: string[];
  suggested_actions: string[];
  engine: "heuristics" | "hybrid" | "threat-graph";
}

export const BLOCK_ACTIONS = [
  "Do not click any links in this message",
  "Do not enter credentials or share OTPs",
  "Delete the message and report it to the impersonated brand",
];

/**
 * Stage 0 for every scanner surface (text, url, qr, file, chat).
 * One indexed RPC round-trip against the community graph BEFORE any LLM spend.
 */
export async function graphPreCheck(
  supabase: SupabaseClient<any>,
  content: string,
  domains: string[] = [],
  urls: string[] = [],
): Promise<{ fp: ThreatFingerprints; hits: GraphHit[]; blocking: GraphHit | null }> {
  const fp = await fingerprint(content, domains, urls);
  const hits = await lookupGraph(supabase, fp.all);
  return { fp, hits, blocking: strongestHit(hits) };
}

/** Human-readable justification for a cached community verdict. */
export function graphExplanation(hit: GraphHit): string {
  return `Blocked instantly by the community threat graph — no AI analysis was needed. This exact ${hit.signature_type} fingerprint has been reported ${hit.sightings} time(s) by other Sentinel users, confirmed ${hit.confirmations} time(s), and carries a community threat score of ${Math.round(Number(hit.threat_score))}/100.`;
}


async function runLlmStage(
  content: string,
  inputType: string,
  heur: HeuristicReport,
  graphHits: GraphHit[],
  ai?: AiConfigInput,
): Promise<AiResult> {
  const graphNote = graphHits.length
    ? `\n--- COMMUNITY THREAT GRAPH ---\n${graphHits
        .map((h) => `${h.signature_type} signature seen ${h.sightings}x, community score ${Math.round(Number(h.threat_score))}/100, labelled "${h.category}" (${h.risk_level})`)
        .join("\n")}`
    : "";

  const { data } = await chatCompletion(
    {
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Input type: ${inputType}\n\n--- STAGE 1 HEURISTIC METADATA ---\n${heuristicSummary(heur, inputType)}${graphNote}\n\n--- CONTENT ---\n${content}`,
        },
      ],
      response_format: { type: "json_object" },
    },
    ai,
  );

  const raw = data?.choices?.[0]?.message?.content ?? "{}";
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = String(raw).match(/\{[\s\S]*\}/);
    parsed = m ? JSON.parse(m[0]!) : {};
  }

  const phrases = new Set<string>([
    ...(Array.isArray(parsed.suspicious_phrases) ? parsed.suspicious_phrases.map(String) : []),
    ...heur.phrases,
  ]);

  return {
    is_spam: !!parsed.is_spam,
    confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
    category: String(parsed.category || "Other Spam"),
    risk_level: String(parsed.risk_level || "low"),
    explanation: String(parsed.explanation || ""),
    suspicious_phrases: [...phrases].slice(0, 20),
    suggested_actions: Array.isArray(parsed.suggested_actions) ? parsed.suggested_actions.map(String) : [],
    engine: "hybrid",
  };
}

export interface DetectOutput {
  result: AiResult;
  heur: HeuristicReport;
  fp: ThreatFingerprints;
  graphHit: GraphHit | null;
}

export async function detect(
  supabase: SupabaseClient<any>,
  content: string,
  inputType: string,
  ai?: AiConfigInput,
): Promise<DetectOutput> {
  const heur = runHeuristics(content, inputType);
  const fp = await fingerprint(content, heur.domains, heur.urls);

  // Stage 0 — indexed hash lookup against the community graph, before any LLM spend.
  const hits = await lookupGraph(supabase, fp.all);
  const blocking = strongestHit(hits);

  if (blocking) {
    return {
      result: {
        is_spam: true,
        confidence: Math.round(Math.min(100, Number(blocking.threat_score))),
        category: blocking.category,
        risk_level: blocking.risk_level,
        explanation: `Blocked instantly by the community threat graph. This exact ${blocking.signature_type} fingerprint has been reported ${blocking.sightings} time(s) by other Sentinel users and carries a community threat score of ${Math.round(Number(blocking.threat_score))}/100. No AI analysis was needed.`,
        suspicious_phrases: heur.phrases,
        suggested_actions: BLOCK_ACTIONS,
        engine: "threat-graph",
      },
      heur,
      fp,
      graphHit: blocking,
    };
  }

  if (heur.decisive) {
    return {
      result: {
        is_spam: true,
        confidence: 100,
        category: heur.decisive.category,
        risk_level: heur.decisive.risk_level,
        explanation: heur.decisive.explanation,
        suspicious_phrases: heur.phrases,
        suggested_actions: BLOCK_ACTIONS,
        engine: "heuristics",
      },
      heur,
      fp,
      graphHit: null,
    };
  }

  return { result: await runLlmStage(content, inputType, heur, hits, ai), heur, fp, graphHit: null };
}

const CRITICAL_CATEGORIES = ["phishing", "scam", "malicious url", "banking scam", "crypto scam"];

export function shouldBroadcast(result: AiResult): boolean {
  if (!result.is_spam) return false;
  if (String(result.risk_level).toLowerCase() === "critical") return true;
  const c = String(result.category).toLowerCase();
  return CRITICAL_CATEGORIES.some((k) => c.includes(k)) && result.confidence >= 80;
}

/** Fire-and-forget propagation of a critical verdict into the shared index. */
export async function propagate(
  supabase: SupabaseClient<any>,
  fp: ThreatFingerprints,
  result: AiResult,
): Promise<void> {
  await broadcast(supabase, {
    hash: fp.content,
    signature_type: "content",
    preview: `${result.category} · ${result.risk_level}`,
    category: result.category,
    risk_level: result.risk_level,
  });
  for (const d of fp.domains) {
    await broadcast(supabase, {
      hash: d.hash,
      signature_type: "domain",
      preview: d.host,
      category: result.category,
      risk_level: result.risk_level,
    });
  }
}

/** Active-defense eligibility: only for the worst verdicts. */
export function defenseEligible(result: { is_spam: boolean; risk_level: string; category: string }): boolean {
  if (!result.is_spam) return false;
  const risk = String(result.risk_level).toLowerCase();
  const cat = String(result.category).toLowerCase();
  return risk === "critical" || cat.includes("phishing") || cat.includes("scam");
}
