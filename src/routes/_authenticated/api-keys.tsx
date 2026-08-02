import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, CheckCircle2, XCircle, Loader2, ExternalLink, Sparkles, Cloud, Eye, EyeOff, RefreshCw } from "lucide-react";
import { DEFAULT_GROQ_MODEL, readGroqSettings, setGroqSettings } from "@/lib/ai-config";

export const Route = createFileRoute("/_authenticated/api-keys")({
  ssr: false,
  head: () => ({ meta: [{ title: "AI Provider — Sentinel" }] }),
  component: ApiKeysPage,
});

type GroqModel = { id: string; owned_by?: string; context_window?: number; active?: boolean };

// Fallback list mirrors the Groq playground.
const FALLBACK_MODELS: GroqModel[] = [
  { id: "llama-3.3-70b-versatile" },
  { id: "llama-3.1-8b-instant" },
  { id: "openai/gpt-oss-120b" },
  { id: "openai/gpt-oss-20b" },
  { id: "openai/gpt-oss-safeguard-20b" },
  { id: "groq/compound" },
  { id: "groq/compound-mini" },
  { id: "qwen/qwen3-32b" },
  { id: "meta-llama/llama-4-scout-17b-16e-instruct" },
  { id: "meta-llama/llama-prompt-guard-2-22m" },
  { id: "meta-llama/llama-prompt-guard-2-86m" },
  { id: "allam-2-7b" },
];

function ApiKeysPage() {
  const initial = readGroqSettings();
  const [apiKey, setApiKey] = useState(initial.apiKey);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [model, setModel] = useState(initial.model || DEFAULT_GROQ_MODEL);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<GroqModel[]>(FALLBACK_MODELS);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<null | { ok: boolean; msg: string }>(null);

  // Persist on any change so the rest of the app picks it up immediately.
  useEffect(() => {
    setGroqSettings({ enabled, apiKey, model });
  }, [enabled, apiKey, model]);

  const fetchModels = async () => {
    if (!apiKey.trim()) return toast.error("Enter your Groq API key first");
    setLoadingModels(true);
    try {
      const r = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!r.ok) throw new Error(`Groq returned ${r.status}`);
      const j = await r.json();
      const list: GroqModel[] = (j.data || [])
        .filter((m: any) => m.active !== false)
        .map((m: any) => ({ id: String(m.id), owned_by: m.owned_by, context_window: m.context_window, active: m.active }));
      if (list.length) {
        list.sort((a, b) => a.id.localeCompare(b.id));
        setModels(list);
        toast.success(`Loaded ${list.length} models from Groq`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load models");
    } finally {
      setLoadingModels(false);
    }
  };

  const test = async () => {
    if (!apiKey.trim()) return toast.error("Enter your Groq API key first");
    setTesting(true);
    setTestResult(null);
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey.trim()}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Reply with the single word: ok" }],
          max_tokens: 5,
        }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`${r.status}: ${t.slice(0, 200)}`);
      }
      const j = await r.json();
      const reply = j?.choices?.[0]?.message?.content?.trim() || "(no reply)";
      setTestResult({ ok: true, msg: `Model responded: "${reply}"` });
      toast.success("Groq connection successful");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTestResult({ ok: false, msg });
      toast.error("Test failed");
    } finally {
      setTesting(false);
    }
  };

  const activeMode = enabled && apiKey.trim() ? "groq" : "lovable";

  return (
    <div className="min-w-0 max-w-3xl space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground"><KeyRound className="h-3.5 w-3.5" /> Inference routing</div>
        <h1 className="display-page mt-2">AI Provider</h1>
        <p className="meta mt-2 max-w-2xl leading-relaxed text-muted-foreground">
          Sentinel runs on Lovable AI by default. Add a Groq key and enable Groq mode to route every AI call — scans, chat, URL, QR, attachments — through Groq instead.
        </p>
      </header>

      {/* Current mode */}
      <section className="panel">
        <div className="border-b border-border px-4 py-2">
          <span className="panel-label text-muted-foreground">Active provider</span>
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center border border-border">
            {activeMode === "groq" ? <Sparkles className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <div className="font-mono text-sm font-bold uppercase tracking-[0.12em]">{activeMode === "groq" ? "Groq" : "Lovable AI"}</div>
            <div className="meta mt-1 truncate text-muted-foreground">{activeMode === "groq" ? model : "google/gemini-3-flash-preview"}</div>
          </div>
          <span className={activeMode === "groq" ? "status-token-solid" : "status-token"}>{activeMode === "groq" ? "[GROQ ON]" : "[DEFAULT]"}</span>
        </div>
      </section>

      {/* Groq settings */}
      <section className="panel">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="panel-label">Groq mode</div>
            <p className="meta mt-1.5 text-muted-foreground">Key stored in this browser only — never sent to Sentinel's database.</p>
          </div>
          <button
            onClick={() => {
              if (!apiKey.trim() && !enabled) return toast.error("Add your Groq API key first");
              setEnabled((v) => !v);
            }}
            aria-pressed={enabled}
            aria-label="Toggle Groq mode"
            className={`h-11 w-24 shrink-0 border border-border font-mono text-[0.65rem] font-bold uppercase tracking-[0.16em] transition-colors ${enabled ? "mono-invert" : "bg-background text-foreground"}`}
          >
            {enabled ? "ON" : "OFF"}
          </button>
        </div>

        <div className="space-y-5 p-4">
          <div className="min-w-0">
            <label htmlFor="groq-key" className="panel-label text-muted-foreground">Groq API key</label>
            <div className="relative mt-2">
              <input
                id="groq-key"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="gsk_..."
                autoComplete="off"
                spellCheck={false}
                className="field pr-12"
              />
              <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? "Hide key" : "Show key"} className="no-min-target absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center">
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="meta mt-2 flex flex-wrap items-center gap-1 text-muted-foreground">
              Get a key at
              <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">
                console.groq.com/keys <ExternalLink className="h-3 w-3" />
              </a>
              — free tier available.
            </div>
          </div>

          <div className="min-w-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <label htmlFor="groq-model" className="panel-label text-muted-foreground">Model</label>
              <button
                onClick={fetchModels}
                disabled={loadingModels || !apiKey.trim()}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 border border-border px-2.5 font-mono text-[0.65rem] font-bold uppercase tracking-[0.14em] glass-hover disabled:opacity-45"
              >
                {loadingModels ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                Refresh
              </button>
            </div>
            <select id="groq-model" value={model} onChange={(e) => setModel(e.target.value)} className="field mt-2">
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}{m.context_window ? ` — ${(m.context_window / 1000).toFixed(0)}K ctx` : ""}
                </option>
              ))}
            </select>
            <p className="meta mt-2 text-muted-foreground">Any model in your Groq playground works here.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button onClick={test} disabled={testing || !apiKey.trim()} className="btn-mono">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Test connection
            </button>
            {apiKey && (
              <button
                onClick={() => { setApiKey(""); setEnabled(false); setTestResult(null); toast.success("Cleared"); }}
                className="font-mono text-[0.65rem] uppercase tracking-[0.16em] underline"
              >
                Clear key
              </button>
            )}
          </div>

          {testResult && (
            <div className={`grid grid-cols-[auto_minmax(0,1fr)] gap-2 border-2 p-3 ${testResult.ok ? "border-foreground mono-invert" : "border-border"}`}>
              {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              <span className="meta break-all">{testResult.msg}</span>
            </div>
          )}
        </div>
      </section>

      <section className="panel p-4">
        <div className="panel-label">How it works</div>
        <ul className="mt-3 space-y-2">
          {[
            "Groq mode is off by default — the app uses the Lovable AI Gateway.",
            "Toggle Groq mode on to route every AI call (chat, scans, URL, QR, files) through your Groq key.",
            "Your key stays in this browser only. Turning it off restores Lovable AI instantly.",
          ].map((t, i) => (
            <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-xs">
              <span className="font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
              <span className="break-words">{t}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

