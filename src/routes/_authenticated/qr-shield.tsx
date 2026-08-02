import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import jsQR from "jsqr";
import { startQrScan, runQrScan } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { useScanRealtime } from "@/hooks/use-scan-realtime";
import { PendingScanCard } from "@/components/pending-scan-card";
import { toast } from "sonner";
import { QrCode, Loader2, Upload, ShieldCheck, ShieldAlert, ExternalLink, CheckCircle2 } from "lucide-react";
import { ThreatGraphBadge, ActiveDefenseTrigger } from "@/components/active-defense-trigger";

export const Route = createFileRoute("/_authenticated/qr-shield")({
  head: () => ({ meta: [{ title: "QR Shield — Sentinel" }] }),
  component: QrPage,
});

type Result = Awaited<ReturnType<typeof runQrScan>>;

async function decodeQr(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const max = 1200;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  if (!code) throw new Error("No QR code detected in the image");
  return code.data;
}

function QrPage() {
  const start = useServerFn(startQrScan);
  const run = useServerFn(runQrScan);
  const qc = useQueryClient();
  const [payload, setPayload] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const live = useScanRealtime(pendingId, () => {
    qc.invalidateQueries({ queryKey: ["scans"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  });

  const mut = useMutation({
    mutationFn: async (p: string) => {
      const { scan_id } = await start({ data: { payload: p } as any });
      setPendingId(scan_id);
      qc.invalidateQueries({ queryKey: ["scans"] });
      return run({ data: { scan_id, payload: p, ai: getAiConfig() } as any }) as Promise<Result>;
    },
    onSuccess: (r) => {
      setResult(r);
      setPendingId(null);
      qc.invalidateQueries({ queryKey: ["scans"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast[r.verdict === "safe" ? "success" : "warning"](`QR verdict: ${r.verdict}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Please upload an image");
    if (file.size > 10 * 1024 * 1024) return toast.error("Image too large (max 10MB)");
    setDecoding(true);
    setResult(null);
    try {
      const data = await decodeQr(file);
      setPayload(data);
      setPreview(URL.createObjectURL(file));
      toast.success("QR decoded");
      mut.mutate(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to decode QR");
    } finally {
      setDecoding(false);
    }
  };

  const analyzeManual = () => {
    if (!payload?.trim()) return toast.error("Paste or upload a QR payload");
    mut.mutate(payload);
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground"><QrCode className="h-3.5 w-3.5" /> Optical payload</div>
        <h1 className="display-page mt-2">QR Shield</h1>
        <p className="meta mt-2 max-w-2xl text-muted-foreground">Upload a QR code image — we decode it and analyze the destination before you open it.</p>
      </header>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
        className={`scan-bay border-dashed p-6 text-center sm:p-10 ${dragOver ? "scan-bay-active" : ""}`}
      >
        {preview ? (
          <img src={preview} alt="Uploaded QR code" className="mx-auto mb-5 max-h-56 border border-border object-contain" />
        ) : (
          <QrCode className="mx-auto mb-4 h-14 w-14 text-muted-foreground" />
        )}
        <label className="btn-mono cursor-pointer">
          <Upload className="h-4 w-4" /> {decoding ? "Decoding…" : "Upload QR image"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </label>
        <p className="meta mt-4 text-muted-foreground">PNG · JPG · WEBP up to 10MB — decoded in your browser.</p>
      </div>

      <div className="panel">
        <div className="border-b border-border px-4 py-2">
          <span className="panel-label text-muted-foreground">Decoded payload (editable)</span>
        </div>
        <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <input value={payload ?? ""} onChange={(e) => setPayload(e.target.value)} aria-label="QR payload" placeholder="Or paste a QR payload manually…" className="field" />
          <button onClick={analyzeManual} disabled={mut.isPending || !payload?.trim()} className="btn-mono">
            {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Analyze
          </button>
        </div>
      </div>

      {pendingId && !result && <PendingScanCard scanId={pendingId} label={payload ?? "QR payload"} live={live} />}
      {result && <QrResult r={result} />}
    </div>
  );
}

function QrResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  return (
    <div className="panel min-w-0 animate-in fade-in-50 duration-300">
      <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-border p-4 sm:p-6 ${bad ? "verdict-bad" : "verdict-good"}`}>
        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-md border ${bad ? "status-danger" : "status-safe"}`}>
          {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-black uppercase tracking-tighter sm:text-3xl">{r.verdict}</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className={bad ? "status-token status-danger" : "status-token"}>{r.payload_type}</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>[{String(r.risk_level).toUpperCase()}]</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>{r.confidence}% conf</span>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <ThreatGraphBadge verdict={r as any} />
        <ActiveDefenseTrigger verdict={r as any} />
        <div className="min-w-0">
          <h4 className="panel-label mb-2 text-muted-foreground">Destination</h4>
          <div className="border border-border bg-muted/30 p-3 font-mono text-xs break-all">{r.payload}</div>
          {r.is_url && r.url_info && (
            <div className="mt-3 grid grid-cols-1 border border-border sm:grid-cols-3">
              <Cell label="Domain" value={r.url_info.domain} />
              <Cell label="Age" value={r.url_info.ageDays != null ? `${r.url_info.ageDays} days` : "Unknown"} />
              <Cell label="HTTPS" value={r.url_info.https ? "Yes" : "No"} />
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h4 className="panel-label mb-2 text-muted-foreground">Explanation</h4>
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

        {r.is_url && !bad && (
          <a href={r.payload} target="_blank" rel="noopener noreferrer" className="btn-mono-ghost">
            <ExternalLink className="h-4 w-4" /> Open URL (only if you trust it)
          </a>
        )}
      </div>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border-b border-r border-border p-3 last:border-r-0 sm:border-b-0">
      <div className="panel-label text-muted-foreground">{label}</div>
      <div className="mt-1.5 truncate font-mono text-xs font-bold">{value}</div>
    </div>
  );
}

