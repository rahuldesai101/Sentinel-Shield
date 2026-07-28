import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { analyzeAttachment } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { toast } from "sonner";
import { FileWarning, Upload, Loader2, ShieldCheck, ShieldAlert, FileText, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/file-scan")({
  head: () => ({ meta: [{ title: "Attachment Analysis — Sentinel" }] }),
  component: FilePage,
});

type Result = Awaited<ReturnType<typeof analyzeAttachment>>;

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
  const fn = useServerFn(analyzeAttachment);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const mut = useMutation({
    mutationFn: async (f: File) => {
      const text_sample = await readTextSample(f);
      return fn({ data: { name: f.name, size: f.size, mime: f.type || undefined, text_sample, ai: getAiConfig() } as any });
    },
    onSuccess: (r) => {
      setResult(r);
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><FileWarning className="h-6 w-6 text-primary" /> Attachment Analysis</h1>
        <p className="text-sm text-muted-foreground">Upload any file — we'll flag malware risks, macro documents, and phishing lures.</p>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
        className={`rounded-2xl border-2 border-dashed p-8 text-center transition ${dragOver ? "border-primary bg-primary/5" : "border-border bg-card"}`}
      >
        <Upload className="h-14 w-14 mx-auto text-muted-foreground mb-3" />
        <label className="inline-flex items-center gap-2 cursor-pointer rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90">
          <Upload className="h-4 w-4" /> Choose file
          <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </label>
        <p className="mt-3 text-xs text-muted-foreground">Any file type up to 20MB. Files are analyzed locally; only metadata + optional text sample is sent to the AI.</p>
      </div>

      {file && (
        <div className="rounded-xl border bg-card p-4 flex items-center gap-3 text-sm">
          <FileText className="h-5 w-5 text-muted-foreground" />
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate">{file.name}</div>
            <div className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB · {file.type || "unknown type"}</div>
          </div>
          {mut.isPending && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
        </div>
      )}

      {result && <FileResult r={result} />}
    </div>
  );
}

function FileResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  return (
    <div className="rounded-2xl border bg-card overflow-hidden animate-in fade-in-50 slide-in-from-bottom-2 duration-500">
      <div className={`p-6 border-b ${bad ? "bg-destructive/5 border-destructive/20" : "bg-success/5 border-success/20"}`}>
        <div className="flex items-start gap-4">
          <div className={`h-12 w-12 rounded-xl grid place-items-center ${bad ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"}`}>
            {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-2xl font-bold capitalize">{r.verdict}</div>
            <div className="mt-1 text-sm text-muted-foreground truncate">{r.name}</div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded-full bg-background border">{r.category}</span>
              <span className="px-2 py-1 rounded-full bg-background border">Risk: {r.risk_level}</span>
              <span className="px-2 py-1 rounded-full bg-background border">{r.confidence}% confidence</span>
              <span className="px-2 py-1 rounded-full bg-background border">.{r.extension || "?"}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5 text-sm">
        <div>
          <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Analysis</h4>
          <p className="leading-relaxed">{r.explanation}</p>
        </div>
        {r.red_flags.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Red Flags</h4>
            <div className="flex flex-wrap gap-2">{r.red_flags.map((x: string, i: number) => <span key={i} className="px-2 py-1 rounded-md bg-destructive/10 text-destructive text-xs">{x}</span>)}</div>
          </div>
        )}
        {r.recommendations.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Recommendations</h4>
            <ul className="space-y-1.5">{r.recommendations.map((x: string, i: number) => <li key={i} className="flex items-start gap-2"><CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />{x}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}
