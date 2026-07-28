import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { AiConfigSchema, resolveAiEndpoint, type AiConfigInput } from "@/lib/ai-provider.server";

const SCAN_INPUT = z.object({
  content: z.string().min(1).max(50000),
  input_type: z.enum(["text", "email", "sms", "url", "file", "image"]).default("text"),
  ai: AiConfigSchema,
});

const SYSTEM_PROMPT = `You are Sentinel, an expert spam/scam/fraud detection engine. Analyze the user-supplied content and classify it.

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

interface AiResult {
  is_spam: boolean;
  confidence: number;
  category: string;
  risk_level: string;
  explanation: string;
  suspicious_phrases: string[];
  suggested_actions: string[];
}

async function runAi(content: string, inputType: string, ai?: AiConfigInput): Promise<AiResult> {
  const ep = resolveAiEndpoint(ai);

  const body: Record<string, unknown> = {
    model: ep.model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `Input type: ${inputType}\n\nContent:\n${content}` },
    ],
    response_format: { type: "json_object" },
  };

  const res = await fetch(ep.chatUrl, {
    method: "POST",
    headers: ep.headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    if (res.status === 429) throw new Error("Rate limit exceeded. Try again in a moment.");
    if (res.status === 402) throw new Error("AI credits exhausted. Add credits to continue.");
    if (res.status === 401) throw new Error(`${ep.provider === "groq" ? "Groq" : "AI"} API key rejected. Check your key in the AI Provider tab.`);
    throw new Error(`AI error: ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content ?? "{}";
  // Some models wrap JSON in prose or code fences; extract the first object.
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = String(raw).match(/\{[\s\S]*\}/);
    parsed = m ? JSON.parse(m[0]) : {};
  }

  return {
    is_spam: !!parsed.is_spam,
    confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
    category: String(parsed.category || "Other Spam"),
    risk_level: String(parsed.risk_level || "low"),
    explanation: String(parsed.explanation || ""),
    suspicious_phrases: Array.isArray(parsed.suspicious_phrases) ? parsed.suspicious_phrases.map(String) : [],
    suggested_actions: Array.isArray(parsed.suggested_actions) ? parsed.suggested_actions.map(String) : [],
  };
}

export const analyzeContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SCAN_INPUT.parse(input))
  .handler(async ({ data, context }) => {
    const result = await runAi(data.content, data.input_type, data.ai);
    const preview = data.content.slice(0, 200);

    const { data: row, error } = await context.supabase
      .from("scan_history")
      .insert({
        user_id: context.userId,
        input_type: data.input_type,
        input_preview: preview,
        input_full: data.content.slice(0, 10000),
        is_spam: result.is_spam,
        confidence: result.confidence,
        category: result.category,
        risk_level: result.risk_level,
        explanation: result.explanation,
        suspicious_phrases: result.suspicious_phrases,
        suggested_actions: result.suggested_actions,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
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
      .select("is_spam, confidence, category, risk_level, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });
