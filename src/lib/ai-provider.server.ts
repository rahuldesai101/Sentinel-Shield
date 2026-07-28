// Server-side AI provider resolver. Picks between Lovable AI Gateway and
// user-supplied Groq API based on the client-provided config.
import { z } from "zod";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";

export const AiConfigSchema = z
  .object({
    provider: z.enum(["lovable", "groq"]).optional(),
    apiKey: z.string().max(500).optional(),
    model: z.string().max(200).optional(),
  })
  .optional();

export type AiConfigInput = z.infer<typeof AiConfigSchema>;

const GROQ_BASE = "https://api.groq.com/openai/v1";
const LOVABLE_BASE = "https://ai.gateway.lovable.dev/v1";
const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
const DEFAULT_LOVABLE_MODEL = "google/gemini-3-flash-preview";

export function resolveAiEndpoint(cfg?: AiConfigInput) {
  if (cfg?.provider === "groq" && cfg.apiKey) {
    return {
      provider: "groq" as const,
      baseUrl: GROQ_BASE,
      chatUrl: `${GROQ_BASE}/chat/completions`,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      } as Record<string, string>,
      model: cfg.model || DEFAULT_GROQ_MODEL,
    };
  }
  const key = process.env.LOVABLE_API_KEY;
  if (!key) {
    throw new Error(
      "AI not configured. Add a Groq API key in the AI Provider tab and enable Groq mode, or configure Lovable AI."
    );
  }
  return {
    provider: "lovable" as const,
    baseUrl: LOVABLE_BASE,
    chatUrl: `${LOVABLE_BASE}/chat/completions`,
    headers: {
      "Content-Type": "application/json",
      "Lovable-API-Key": key,
    } as Record<string, string>,
    model: DEFAULT_LOVABLE_MODEL,
  };
}

export function resolveAiSdkProvider(cfg?: AiConfigInput) {
  if (cfg?.provider === "groq" && cfg.apiKey) {
    const p = createOpenAICompatible({
      name: "groq",
      baseURL: GROQ_BASE,
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    return { provider: p, model: cfg.model || DEFAULT_GROQ_MODEL, kind: "groq" as const };
  }
  const key = process.env.LOVABLE_API_KEY;
  if (!key) {
    throw new Error(
      "AI not configured. Add a Groq API key in the AI Provider tab and enable Groq mode, or configure Lovable AI."
    );
  }
  return {
    provider: createLovableAiGatewayProvider(key),
    model: DEFAULT_LOVABLE_MODEL,
    kind: "lovable" as const,
  };
}
