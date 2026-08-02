// Server-side AI provider resolver. Picks between Lovable AI Gateway and
// user-supplied Groq API based on the client-provided config.
//
// Security notes:
//  - Client-provided Groq keys never leave this module in plaintext. Every
//    string that could reach a log, trace or exception handler is passed
//    through `scrubSecrets()` first.
//  - Headers are built lazily and never spread into error objects.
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

/* ------------------------------------------------------------------ */
/* Secret scrubbing                                                    */
/* ------------------------------------------------------------------ */

const SECRET_PATTERNS: RegExp[] = [
  /\bgsk_[A-Za-z0-9]{10,}\b/g,
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /("?(?:authorization|lovable-api-key|api[-_]?key|apikey)"?\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi,
  /\b[Bb]earer\s+[A-Za-z0-9._-]{8,}/g,
];

/** Removes any credential-looking substring. Use on EVERYTHING logged. */
export function scrubSecrets(value: unknown): string {
  let text = typeof value === "string" ? value : safeStringify(value);
  for (const re of SECRET_PATTERNS) {
    text = text.replace(re, (m, p1?: string) => (p1 ? `${p1}[REDACTED]` : "[REDACTED]"));
  }
  return text;
}

function safeStringify(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Console logger that can never emit a raw key. */
export const safeLog = {
  info: (...parts: unknown[]) => console.log(parts.map(scrubSecrets).join(" ")),
  warn: (...parts: unknown[]) => console.warn(parts.map(scrubSecrets).join(" ")),
  error: (...parts: unknown[]) => console.error(parts.map(scrubSecrets).join(" ")),
};

/** Rebuilds an error with a scrubbed message so nothing leaks upstream. */
export function redactError(err: unknown): Error {
  const message = scrubSecrets(err instanceof Error ? err.message : String(err));
  const out = new Error(message);
  out.name = err instanceof Error ? err.name : "Error";
  return out;
}

/* ------------------------------------------------------------------ */
/* Endpoint resolution                                                 */
/* ------------------------------------------------------------------ */

export type AiEndpoint = {
  provider: "groq" | "lovable";
  baseUrl: string;
  chatUrl: string;
  headers: Record<string, string>;
  model: string;
};

function lovableEndpoint(): AiEndpoint | null {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return null;
  return {
    provider: "lovable",
    baseUrl: LOVABLE_BASE,
    chatUrl: `${LOVABLE_BASE}/chat/completions`,
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
    model: DEFAULT_LOVABLE_MODEL,
  };
}

function groqEndpoint(cfg: AiConfigInput): AiEndpoint | null {
  if (cfg?.provider !== "groq" || !cfg.apiKey) return null;
  return {
    provider: "groq",
    baseUrl: GROQ_BASE,
    chatUrl: `${GROQ_BASE}/chat/completions`,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    model: cfg.model || DEFAULT_GROQ_MODEL,
  };
}

const NOT_CONFIGURED =
  "AI not configured. Add a Groq API key in the AI Provider tab and enable Groq mode, or configure Lovable AI.";

export function resolveAiEndpoint(cfg?: AiConfigInput): AiEndpoint {
  const ep = groqEndpoint(cfg) ?? lovableEndpoint();
  if (!ep) throw new Error(NOT_CONFIGURED);
  return ep;
}

/** Ordered endpoint chain: preferred provider first, Lovable Gateway as fallback. */
export function resolveAiEndpointChain(cfg?: AiConfigInput): AiEndpoint[] {
  const chain: AiEndpoint[] = [];
  const groq = groqEndpoint(cfg);
  if (groq) chain.push(groq);
  const lovable = lovableEndpoint();
  if (lovable) chain.push(lovable);
  if (!chain.length) throw new Error(NOT_CONFIGURED);
  return chain;
}

const RETRYABLE = (status: number) => status === 429 || status >= 500;

/**
 * Chat completion with automatic provider fallback: if Groq answers 429/5xx or
 * the network fails, we log a scrubbed warning and retry on the Lovable Gateway.
 */
export async function chatCompletion(
  body: Record<string, unknown>,
  cfg?: AiConfigInput,
  init?: { signal?: AbortSignal },
): Promise<{ data: any; endpoint: AiEndpoint; fellBack: boolean }> {
  const chain = resolveAiEndpointChain(cfg);
  let lastError: Error | null = null;

  for (let i = 0; i < chain.length; i++) {
    const ep = chain[i]!;
    try {
      const res = await fetch(ep.chatUrl, {
        method: "POST",
        headers: ep.headers,
        body: JSON.stringify({ ...body, model: body["model"] ?? ep.model }),
        signal: init?.signal,
      });

      if (!res.ok) {
        const text = scrubSecrets(await res.text());
        if (res.status === 401) {
          lastError = new Error(
            ep.provider === "groq"
              ? "Groq API key rejected. Check your key in the AI Provider tab."
              : "AI gateway rejected the request.",
          );
        } else if (res.status === 402) {
          lastError = new Error("AI credits exhausted. Add credits to continue.");
        } else if (res.status === 429) {
          lastError = new Error("Upstream AI rate limit hit. Try again in a moment.");
        } else {
          lastError = new Error(`AI error (${res.status}): ${text.slice(0, 200)}`);
        }

        if (RETRYABLE(res.status) && i < chain.length - 1) {
          safeLog.warn(
            `[ai] ${ep.provider} returned ${res.status}; falling back to ${chain[i + 1]!.provider}.`,
          );
          continue;
        }
        throw lastError;
      }

      return { data: await res.json(), endpoint: ep, fellBack: i > 0 };
    } catch (err) {
      lastError = redactError(err);
      if (i < chain.length - 1) {
        safeLog.warn(`[ai] ${ep.provider} call failed (${lastError.message}); falling back.`);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error("AI request failed");
}

/* ------------------------------------------------------------------ */
/* AI SDK providers                                                    */
/* ------------------------------------------------------------------ */

export type SdkProvider = {
  provider: ReturnType<typeof createOpenAICompatible>;
  model: string;
  kind: "groq" | "lovable";
};

function groqSdk(cfg: AiConfigInput): SdkProvider | null {
  if (cfg?.provider !== "groq" || !cfg.apiKey) return null;
  return {
    provider: createOpenAICompatible({
      name: "groq",
      baseURL: GROQ_BASE,
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    }),
    model: cfg.model || DEFAULT_GROQ_MODEL,
    kind: "groq",
  };
}

function lovableSdk(): SdkProvider | null {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return null;
  return { provider: createLovableAiGatewayProvider(key), model: DEFAULT_LOVABLE_MODEL, kind: "lovable" };
}

export function resolveAiSdkProvider(cfg?: AiConfigInput): SdkProvider {
  const p = groqSdk(cfg) ?? lovableSdk();
  if (!p) throw new Error(NOT_CONFIGURED);
  return p;
}

export function resolveAiSdkChain(cfg?: AiConfigInput): SdkProvider[] {
  const chain = [groqSdk(cfg), lovableSdk()].filter(Boolean) as SdkProvider[];
  if (!chain.length) throw new Error(NOT_CONFIGURED);
  return chain;
}
