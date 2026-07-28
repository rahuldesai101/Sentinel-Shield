// Client-side AI provider selection. Persists to localStorage so the same
// choice is used across scans, URL/QR/file analysis, and the S.E.N.T.I.N.A.L chat.

export type AiProvider = "lovable" | "groq";

export type AiConfig = {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
};

const K_ENABLED = "sentinel:groq:enabled";
const K_KEY = "sentinel:groq:apiKey";
const K_MODEL = "sentinel:groq:model";

export const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";

export function getAiConfig(): AiConfig {
  if (typeof window === "undefined") return { provider: "lovable" };
  try {
    const enabled = localStorage.getItem(K_ENABLED) === "true";
    const apiKey = localStorage.getItem(K_KEY) || "";
    const model = localStorage.getItem(K_MODEL) || DEFAULT_GROQ_MODEL;
    if (enabled && apiKey) return { provider: "groq", apiKey, model };
  } catch {}
  return { provider: "lovable" };
}

export function setGroqSettings(opts: { enabled: boolean; apiKey?: string; model?: string }) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(K_ENABLED, opts.enabled ? "true" : "false");
    if (opts.apiKey !== undefined) localStorage.setItem(K_KEY, opts.apiKey);
    if (opts.model !== undefined) localStorage.setItem(K_MODEL, opts.model);
    window.dispatchEvent(new Event("sentinel:ai-config-changed"));
  } catch {}
}

export function readGroqSettings() {
  if (typeof window === "undefined") return { enabled: false, apiKey: "", model: DEFAULT_GROQ_MODEL };
  try {
    return {
      enabled: localStorage.getItem(K_ENABLED) === "true",
      apiKey: localStorage.getItem(K_KEY) || "",
      model: localStorage.getItem(K_MODEL) || DEFAULT_GROQ_MODEL,
    };
  } catch {
    return { enabled: false, apiKey: "", model: DEFAULT_GROQ_MODEL };
  }
}
