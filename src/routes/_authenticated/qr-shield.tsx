import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import jsQR from "jsqr";
import { analyzeQrPayload } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { toast } from "sonner";
import { QrCode, Loader2, Upload, ShieldCheck, ShieldAlert, ExternalLink, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/qr-shield")({
  head: () => ({ meta: [{ title: "QR Shield — Sentinel" }] }),
  component: QrPage,
});

type Result = Awaited<ReturnType<typeof analyzeQrPayload>>;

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
  const fn = useServerFn(analyzeQrPayload);
  const qc = useQueryClient();
  const [payload, setPayload] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const mut = useMutation({
    mutationFn: (p: string) => fn({ data: { payload: p, ai: getAiConfig() } as any }),
    onSuccess: (r) => {
      setResult(r);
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><QrCode className="h-6 w-6 text-primary" /> QR Code Shield</h1>
        <p className="text-sm text-muted-foreground">Upload a QR code image — we'll decode it and analyze the destination before you open it.</p>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
        className={`rounded-2xl border-2 border-dashed p-8 text-center transition ${dragOver ? "border-primary bg-primary/5" : "border-border bg-card"}`}
      >
        {preview ? (
          <img src={preview} alt="QR" className="max-h-56 mx-auto rounded-lg mb-4" />
        ) : (
          <QrCode className="h-14 w-14 mx-auto text-muted-foreground mb-3" />
        )}
        <label className="inline-flex items-center gap-2 cursor-pointer rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90">
          <Upload className="h-4 w-4" /> {decoding ? "Decoding…" : "Upload QR image"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </label>
        <p className="mt-3 text-xs text-muted-foreground">PNG, JPG, WEBP up to 10MB. Files are processed in your browser.</p>
      </div>

      <div className="rounded-2xl border bg-card p-4 space-y-2">
        <label className="text-xs font-medium text-muted-foreground">Decoded payload (editable)</label>
        <div className="flex gap-2">
          <input value={payload ?? ""} onChange={(e) => setPayload(e.target.value)} placeholder="Or paste a QR payload manually…" className="flex-1 rounded-md border bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-ring" />
          <button onClick={analyzeManual} disabled={mut.isPending || !payload?.trim()} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2">
            {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Analyze
          </button>
        </div>
      </div>

      {result && <QrResult r={result} />}
    </div>
  );
}

function QrResult({ r }: { r: Result }) {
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
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded-full bg-background border">Type: {r.payload_type}</span>
              <span className="px-2 py-1 rounded-full bg-background border">Risk: {r.risk_level}</span>
              <span className="px-2 py-1 rounded-full bg-background border">{r.confidence}% confidence</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5 text-sm">
        <div>
          <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Destination</h4>
          <div className="rounded-lg bg-muted p-3 font-mono text-xs break-all">{r.payload}</div>
          {r.is_url && r.url_info && (
            <div className="mt-3 grid sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-md border p-2"><div className="text-muted-foreground">Domain</div><div className="font-medium truncate">{r.url_info.domain}</div></div>
              <div className="rounded-md border p-2"><div className="text-muted-foreground">Age</div><div className="font-medium">{r.url_info.ageDays != null ? `${r.url_info.ageDays} days` : "Unknown"}</div></div>
              <div className="rounded-md border p-2"><div className="text-muted-foreground">HTTPS</div><div className={`font-medium ${r.url_info.https ? "text-success" : "text-destructive"}`}>{r.url_info.https ? "Yes" : "No"}</div></div>
            </div>
          )}
        </div>

        <div>
          <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">Explanation</h4>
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

        {r.is_url && !bad && (
          <a href={r.payload} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
            <ExternalLink className="h-4 w-4" /> Open URL (only if you trust it)
          </a>
        )}
      </div>
    </div>
  );
}
