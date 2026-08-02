// Client-side AI provider selection. Persists to localStorage so the same
// choice is used across scans, URL/QR/file analysis, and the S.E.N.T.I.N.A.L chat.

export type AiProvider = "lovable" | "groq";

export type AiConfig = {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
};

export type GroqSettings = { enabled: boolean; apiKey: string; model: string };

const K_ENABLED = "sentinel:groq:enabled";
const K_KEY = "sentinel:groq:apiKey";
const K_MODEL = "sentinel:groq:model";

export const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
export const AI_CONFIG_EVENT = "sentinel:ai-config-changed";

// localStorage reads are synchronous disk-backed work. Parse once, then serve
// from this cache until the settings actually change.
let cache: GroqSettings | null = null;

function readFromStorage(): GroqSettings {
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

export function invalidateAiConfigCache() {
  cache = null;
}

export function readGroqSettings(): GroqSettings {
  if (typeof window === "undefined") return readFromStorage();
  if (!cache) cache = readFromStorage();
  return cache;
}

export function getAiConfig(): AiConfig {
  if (typeof window === "undefined") return { provider: "lovable" };
  const s = readGroqSettings();
  if (s.enabled && s.apiKey) return { provider: "groq", apiKey: s.apiKey, model: s.model };
  return { provider: "lovable" };
}

export function setGroqSettings(opts: { enabled: boolean; apiKey?: string; model?: string }) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(K_ENABLED, opts.enabled ? "true" : "false");
    if (opts.apiKey !== undefined) localStorage.setItem(K_KEY, opts.apiKey);
    if (opts.model !== undefined) localStorage.setItem(K_MODEL, opts.model);
    cache = null;
    window.dispatchEvent(new Event(AI_CONFIG_EVENT));
  } catch {}
}

if (typeof window !== "undefined") {
  // Another tab changed the settings — drop the cache so the next read is fresh.
  window.addEventListener("storage", () => { cache = null; });
}
