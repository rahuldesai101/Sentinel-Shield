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
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-primary" /> AI Provider
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Sentinel runs on Lovable AI by default. Add a Groq API key and enable Groq mode to route every AI call — scans, chat, URL, QR, and attachments — through Groq instead. Useful when running the app locally without Lovable AI access.
        </p>
      </div>

      {/* Current mode */}
      <div className="glass rounded-2xl p-5 border border-white/10">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-xl grid place-items-center ${activeMode === "groq" ? "bg-chart-5/20 text-chart-5" : "bg-primary/20 text-primary"}`}>
              {activeMode === "groq" ? <Sparkles className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Active provider</div>
              <div className="font-semibold">
                {activeMode === "groq" ? "Groq" : "Lovable AI"}
                <span className="ml-2 text-xs text-muted-foreground font-normal">
                  {activeMode === "groq" ? model : "google/gemini-3-flash-preview"}
                </span>
              </div>
            </div>
          </div>
          <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
            {activeMode === "groq" ? "Groq mode ON" : "Default"}
          </span>
        </div>
      </div>

      {/* Groq settings */}
      <div className="glass rounded-2xl p-5 border border-white/10 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-semibold flex items-center gap-2"><Sparkles className="h-4 w-4 text-chart-5" /> Groq mode</div>
            <p className="text-xs text-muted-foreground mt-1 max-w-md">
              When enabled, every AI request in the app uses your Groq API key and selected model. Your key is stored only in this browser (localStorage) and never sent to Sentinel's database.
            </p>
          </div>
          <button
            onClick={() => {
              if (!apiKey.trim() && !enabled) return toast.error("Add your Groq API key first");
              setEnabled((v) => !v);
            }}
            className={`relative h-7 w-12 rounded-full transition ${enabled ? "bg-chart-5" : "bg-muted"}`}
            aria-pressed={enabled}
          >
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : "translate-x-0.5"}`} />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">Groq API key</label>
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="gsk_..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-md border bg-card px-3 py-2.5 pr-10 text-sm font-mono outline-none focus:ring-2 focus:ring-ring"
              />
              <button type="button" onClick={() => setShowKey((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="text-xs text-muted-foreground flex items-center gap-1 flex-wrap">
            Get a key from
            <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">
              console.groq.com/keys <ExternalLink className="h-3 w-3" />
            </a>
            — free tier available.
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">Model</label>
            <button
              onClick={fetchModels}
              disabled={loadingModels || !apiKey.trim()}
              className="text-xs inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border hover:bg-muted disabled:opacity-50"
            >
              {loadingModels ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              Refresh model list
            </button>
          </div>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full rounded-md border bg-card px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}{m.context_window ? ` — ${(m.context_window / 1000).toFixed(0)}K ctx` : ""}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Any model available in your Groq playground works here.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={test}
            disabled={testing || !apiKey.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm hover:opacity-90 disabled:opacity-50"
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Test connection
          </button>
          {apiKey && (
            <button
              onClick={() => { setApiKey(""); setEnabled(false); setTestResult(null); toast.success("Cleared"); }}
              className="text-sm text-muted-foreground hover:text-destructive"
            >
              Clear key
            </button>
          )}
        </div>

        {testResult && (
          <div className={`rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2 ${testResult.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-destructive/30 bg-destructive/10 text-destructive"}`}>
            {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
            <span className="break-all">{testResult.msg}</span>
          </div>
        )}
      </div>

      <div className="text-xs text-muted-foreground glass rounded-xl p-4 border border-white/10">
        <div className="font-medium text-foreground mb-1">How it works</div>
        <ul className="list-disc list-inside space-y-1">
          <li>Groq mode is off by default. The app uses Lovable AI Gateway.</li>
          <li>Toggle Groq mode on to route <em>every</em> AI call (chat, scans, URL, QR, files) through your Groq key.</li>
          <li>Your key stays in this browser only. Turning it off restores Lovable AI instantly.</li>
        </ul>
      </div>
    </div>
  );
}
