import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { analyzeContent } from "@/lib/scans.functions";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Mail, MessageSquare, Link2, FileText, Upload, ShieldAlert } from "lucide-react";
import { firePushNotification, isAlertLevel } from "@/hooks/use-alerts";
import { getAiConfig } from "@/lib/ai-config";
import { ThreatGraphBadge, ActiveDefenseTrigger } from "@/components/active-defense-trigger";

export const Route = createFileRoute("/_authenticated/scan")({
  head: () => ({ meta: [{ title: "New Scan — Sentinel" }] }),
  component: ScanPage,
});

const TYPES = [
  { id: "text", label: "Text", icon: FileText, placeholder: "Paste any text you want to analyze..." },
  { id: "email", label: "Email", icon: Mail, placeholder: "Paste the full email content, including subject and links..." },
  { id: "sms", label: "SMS", icon: MessageSquare, placeholder: "Paste the SMS or chat message..." },
  { id: "url", label: "URL", icon: Link2, placeholder: "https://suspicious-link.example" },
] as const;

type Result = Awaited<ReturnType<typeof analyzeContent>>;

function ScanPage() {
  const fn = useServerFn(analyzeContent);
  const qc = useQueryClient();
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("text");
  const [content, setContent] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const mutation = useMutation({
    mutationFn: (v: { content: string; input_type: string }) => fn({ data: { ...v, ai: getAiConfig() } as any }),
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["scans"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      if (isAlertLevel(r.risk_level)) {
        toast.warning(`⚠️ ${String(r.risk_level).toUpperCase()} risk — ${r.category}`, {
          description: "This scan was flagged as high-risk. See details below.",
          duration: 6000,
        });
        firePushNotification(r);
      } else {
        toast.success(r.is_spam ? `Spam detected — ${r.category}` : "Looks safe");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return toast.error("Please enter content to scan");
    mutation.mutate({ content, input_type: type });
  };

  const handleFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) return toast.error("File too large (max 5MB)");
    if (!/text|json|csv|xml/.test(file.type) && !/\.(txt|csv|md|log|eml)$/i.test(file.name)) {
      return toast.error("Only text-based files supported (txt, csv, md, eml)");
    }
    const text = await file.text();
    setContent(text.slice(0, 50000));
    setType("text");
    toast.success(`Loaded ${file.name}`);
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label text-muted-foreground">Analysis console</div>
        <h1 className="display-page mt-2">New Scan</h1>
        <p className="meta mt-2 text-muted-foreground">Paste any content — Sentinel analyzes it with AI.</p>
      </header>

      <form onSubmit={submit} className="space-y-4">
        {/* Input type selector — architectural block row */}
        <div className="grid grid-cols-2 border border-border sm:grid-cols-4">
          {TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setType(t.id)}
              aria-pressed={type === t.id}
              className={`-mb-px -mr-px flex min-h-14 items-center justify-center gap-2 border-b border-r border-border font-mono text-[0.7rem] font-bold uppercase tracking-[0.16em] transition-colors glass-hover ${type === t.id ? "mono-invert" : ""}`}
            >
              <t.icon className="h-4 w-4 shrink-0" /> {t.label}
            </button>
          ))}
        </div>

        {/* Input tray */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault(); setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          className={`scan-bay min-w-0 ${dragOver ? "scan-bay-active" : ""}`}
        >
          <div className="border-b border-border px-4 py-2">
            <span className="panel-label text-muted-foreground">Payload · {type}</span>
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={TYPES.find((t) => t.id === type)!.placeholder}
            rows={10}
            maxLength={50000}
            aria-label="Content to analyze"
            className="w-full resize-y bg-transparent p-4 font-mono text-xs leading-relaxed outline-none"
            style={{ overflowWrap: "anywhere" }}
          />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border px-4 py-2">
            <label className="inline-flex min-w-0 cursor-pointer items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em] hover:underline">
              <Upload className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Upload text file</span>
              <input type="file" accept=".txt,.csv,.md,.log,.eml,text/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
            </label>
            <span className="meta shrink-0 tabular-nums text-muted-foreground">{content.length} / 50,000</span>
          </div>
        </div>

        <button type="submit" disabled={mutation.isPending} className="btn-mono w-full sm:w-auto">
          {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Analyze content
        </button>
      </form>

      {result && <ResultCard result={result} />}
    </div>
  );
}

function ResultCard({ result }: { result: Result }) {
  const spam = result.is_spam;
  const phrases = (result.suspicious_phrases as string[] | null) ?? [];
  const actions = (result.suggested_actions as string[] | null) ?? [];
  const risk = String(result.risk_level).toLowerCase();

  return (
    <div className="panel min-w-0 animate-in fade-in-50 duration-300">
      <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-border p-4 sm:p-6 ${spam ? "verdict-bad" : "verdict-good"}`}>
        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-md border ${spam ? "status-danger" : "status-safe"}`}>
          {spam ? <AlertTriangle className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-black uppercase tracking-tighter sm:text-3xl">{spam ? "Spam detected" : "Looks safe"}</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className={spam ? "status-token status-danger" : "status-token"}>{result.category}</span>
            <span className={spam ? "status-token status-danger" : "status-token"}>[{risk.toUpperCase()}]</span>
            <span className={spam ? "status-token status-danger" : "status-token"}>{Math.round(Number(result.confidence))}% conf</span>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <ThreatGraphBadge verdict={result as any} />
        <ActiveDefenseTrigger verdict={result as any} />
        <div className="min-w-0">
          <h4 className="panel-label mb-2 text-muted-foreground">Explanation</h4>
          <p className="text-sm leading-relaxed break-words">{result.explanation}</p>
        </div>

        {phrases.length > 0 && (
          <div className="min-w-0">
            <h4 className="panel-label mb-2 flex items-center gap-1.5 text-muted-foreground"><ShieldAlert className="h-3.5 w-3.5" /> Suspicious phrases</h4>
            <div className="flex flex-wrap gap-1.5">
              {phrases.map((p, i) => (
                <span key={i} className="border border-border px-2 py-0.5 font-mono text-[0.7rem] break-all">"{p}"</span>
              ))}
            </div>
          </div>
        )}

        {actions.length > 0 && (
          <div className="min-w-0">
            <h4 className="panel-label mb-2 text-muted-foreground">Suggested actions</h4>
            <ul className="space-y-1.5">
              {actions.map((a, i) => (
                <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                  <span className="font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                  <span className="break-words">{a}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

