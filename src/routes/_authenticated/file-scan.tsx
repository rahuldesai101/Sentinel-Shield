import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { startFileScan, runFileScan } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { useScanRealtime } from "@/hooks/use-scan-realtime";
import { PendingScanCard } from "@/components/pending-scan-card";
import { toast } from "sonner";
import { FileWarning, Upload, Loader2, ShieldCheck, ShieldAlert, FileText, CheckCircle2 } from "lucide-react";
import { ThreatGraphBadge, ActiveDefenseTrigger } from "@/components/active-defense-trigger";

export const Route = createFileRoute("/_authenticated/file-scan")({
  head: () => ({ meta: [{ title: "Attachment Analysis — Sentinel" }] }),
  component: FilePage,
});

type Result = Awaited<ReturnType<typeof runFileScan>>;

async function readTextSample(file: File): Promise<string | undefined> {
  const isTexty = /^(text\/|application\/(json|xml|javascript|x-sh|x-httpd-php))/.test(file.type)
    || /\.(txt|csv|md|log|eml|html|htm|json|xml|js|ts|css|py|sh|yaml|yml|ini|conf|rtf)$/i.test(file.name);
  if (!isTexty) return undefined;
  try {
    const slice = file.slice(0, 20000);
    return await slice.text();
  } catch { return undefined; }
}

function FilePage() {
  const start = useServerFn(startFileScan);
  const run = useServerFn(runFileScan);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const live = useScanRealtime(pendingId, () => {
    qc.invalidateQueries({ queryKey: ["scans"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  });

  const mut = useMutation({
    mutationFn: async (f: File) => {
      const { scan_id } = await start({ data: { name: f.name, size: f.size } as any });
      setPendingId(scan_id);
      qc.invalidateQueries({ queryKey: ["scans"] });
      const text_sample = await readTextSample(f);
      return run({
        data: { scan_id, name: f.name, size: f.size, mime: f.type || undefined, text_sample, ai: getAiConfig() } as any,
      }) as Promise<Result>;
    },
    onSuccess: (r) => {
      setResult(r);
      setPendingId(null);
      qc.invalidateQueries({ queryKey: ["scans"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast[r.verdict === "safe" ? "success" : "warning"](`Verdict: ${r.verdict}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleFile = (f: File) => {
    if (f.size > 20 * 1024 * 1024) return toast.error("File too large (max 20MB)");
    setFile(f);
    setResult(null);
    mut.mutate(f);
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground"><FileWarning className="h-3.5 w-3.5" /> Attachment analysis</div>
        <h1 className="display-page mt-2">File Scan</h1>
        <p className="meta mt-2 max-w-2xl text-muted-foreground">Upload any file — we flag malware risks, macro documents, and phishing lures.</p>
      </header>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
        className={`scan-bay border-dashed p-6 text-center sm:p-10 ${dragOver ? "scan-bay-active" : ""}`}
      >
        <Upload className="mx-auto mb-4 h-14 w-14 text-muted-foreground" />
        <label className="btn-mono cursor-pointer">
          <Upload className="h-4 w-4" /> Choose file
          <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </label>
        <p className="meta mx-auto mt-4 max-w-md text-muted-foreground">Any file type up to 20MB — analyzed locally; only metadata and an optional text sample reach the AI.</p>
      </div>

      {file && (
        <div className="panel grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4">
          <FileText className="h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <div className="truncate font-mono text-xs font-bold uppercase tracking-[0.1em]">{file.name}</div>
            <div className="meta mt-1 text-muted-foreground">{(file.size / 1024).toFixed(1)} KB · {file.type || "unknown type"}</div>
          </div>
          {mut.isPending && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
        </div>
      )}

      {pendingId && !result && <PendingScanCard scanId={pendingId} label={file?.name ?? "Attachment"} live={live} />}
      {result && <FileResult r={result} />}
    </div>
  );
}

function FileResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  return (
    <div className="panel min-w-0 animate-in fade-in-50 duration-300">
      <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-border p-4 sm:p-6 ${bad ? "verdict-bad" : "verdict-good"}`}>
        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-md border ${bad ? "status-danger" : "status-safe"}`}>
          {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-black uppercase tracking-tighter sm:text-3xl">{r.verdict}</div>
          <div className="meta mt-1.5 break-all opacity-80">{r.name}</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className={bad ? "status-token status-danger" : "status-token"}>{r.category}</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>[{String(r.risk_level).toUpperCase()}]</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>{r.confidence}% conf</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>.{r.extension || "?"}</span>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <ThreatGraphBadge verdict={r as any} />
        <ActiveDefenseTrigger verdict={r as any} />
        <div className="min-w-0">
          <h4 className="panel-label mb-2 text-muted-foreground">Analysis</h4>
          <p className="text-sm leading-relaxed break-words">{r.explanation}</p>
        </div>
        {r.red_flags.length > 0 && (
          <div className="min-w-0">
            <h4 className="panel-label mb-2 text-muted-foreground">Red flags</h4>
            <div className="flex flex-wrap gap-1.5">{r.red_flags.map((x: string, i: number) => <span key={i} className="status-token-solid">{x}</span>)}</div>
          </div>
        )}
        {r.recommendations.length > 0 && (
          <div className="min-w-0">
            <h4 className="panel-label mb-2 text-muted-foreground">Recommendations</h4>
            <ul className="space-y-1.5">
              {r.recommendations.map((x: string, i: number) => (
                <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-words">{x}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

