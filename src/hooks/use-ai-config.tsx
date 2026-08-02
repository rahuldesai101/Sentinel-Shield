import { useSyncExternalStore } from "react";
import { AI_CONFIG_EVENT, getAiConfig, readGroqSettings, type AiConfig, type AiProvider } from "@/lib/ai-config";

function subscribe(onChange: () => void) {
  window.addEventListener(AI_CONFIG_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(AI_CONFIG_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSnapshot(): AiProvider {
  const s = readGroqSettings();
  return s.enabled && s.apiKey ? "groq" : "lovable";
}

/**
 * Reads the active AI provider from the cached settings store.
 * No localStorage parse happens on re-render — only when settings change.
 */
export function useAiProvider(): AiProvider {
  return useSyncExternalStore(subscribe, getSnapshot, () => "lovable" as const);
}

/** Cached full AI config for request bodies (never re-parses per render). */
export function useAiConfig(): AiConfig {
  useAiProvider();
  return getAiConfig();
}
