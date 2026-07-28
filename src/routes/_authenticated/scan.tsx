import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { analyzeContent } from "@/lib/scans.functions";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Mail, MessageSquare, Link2, FileText, Upload, ShieldAlert } from "lucide-react";
import { firePushNotification, isAlertLevel } from "@/hooks/use-alerts";
import { getAiConfig } from "@/lib/ai-config";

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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">New Scan</h1>
        <p className="text-sm text-muted-foreground">Paste any content — Sentinel will analyze it with AI.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {TYPES.map((t) => (
          <button key={t.id} onClick={() => setType(t.id)}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium transition ${type === t.id ? "border-primary bg-primary/10 text-primary" : "bg-card hover:bg-muted"}`}>
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault(); setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          className={`rounded-2xl border-2 border-dashed transition ${dragOver ? "border-primary bg-primary/5" : "border-border bg-card"}`}
        >
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={TYPES.find((t) => t.id === type)!.placeholder}
            rows={10}
            maxLength={50000}
            className="w-full bg-transparent p-5 text-sm outline-none resize-y font-mono"
          />
          <div className="flex items-center justify-between px-5 py-3 border-t text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer hover:text-foreground">
              <Upload className="h-3.5 w-3.5" /> Upload text file
              <input type="file" accept=".txt,.csv,.md,.log,.eml,text/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
            </label>
            <span>{content.length} / 50,000</span>
          </div>
        </div>

        <button type="submit" disabled={mutation.isPending} className="w-full sm:w-auto rounded-md bg-primary text-primary-foreground px-6 py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2">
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
  const riskCls: Record<string, string> = {
    none: "bg-success/10 text-success",
    low: "bg-success/10 text-success",
    medium: "bg-warning/10 text-warning",
    high: "bg-destructive/10 text-destructive",
    critical: "bg-destructive text-destructive-foreground",
  };
  return (
    <div className="rounded-2xl border bg-card overflow-hidden animate-in fade-in-50 slide-in-from-bottom-2 duration-500">
      <div className={`p-6 ${spam ? "bg-destructive/5 border-b border-destructive/20" : "bg-success/5 border-b border-success/20"}`}>
        <div className="flex items-start gap-4">
          <div className={`h-12 w-12 rounded-xl grid place-items-center ${spam ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"}`}>
            {spam ? <AlertTriangle className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
          </div>
          <div className="flex-1">
            <div className="text-2xl font-bold">{spam ? "Spam detected" : "Looks safe"}</div>
            <div className="mt-1 flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded-full bg-background border">{result.category}</span>
              <span className={`px-2 py-1 rounded-full ${riskCls[risk] || riskCls.low}`}>Risk: {risk}</span>
              <span className="px-2 py-1 rounded-full bg-background border">{Math.round(Number(result.confidence))}% confidence</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5 text-sm">
        <div>
          <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Explanation</h4>
          <p className="leading-relaxed">{result.explanation}</p>
        </div>

        {phrases.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5"><ShieldAlert className="h-3.5 w-3.5" /> Suspicious phrases</h4>
            <div className="flex flex-wrap gap-2">
              {phrases.map((p, i) => (
                <span key={i} className="px-2 py-1 rounded-md bg-destructive/10 text-destructive text-xs font-mono">"{p}"</span>
              ))}
            </div>
          </div>
        )}

        {actions.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Suggested actions</h4>
            <ul className="space-y-1.5">
              {actions.map((a, i) => (
                <li key={i} className="flex items-start gap-2"><CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" /> {a}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
