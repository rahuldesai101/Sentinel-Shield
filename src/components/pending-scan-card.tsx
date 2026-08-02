import { Loader2, ShieldQuestion } from "lucide-react";

/** Optimistic UI for an in-flight asynchronous scan job. */
export function PendingScanCard({ scanId, label, live }: { scanId: string; label: string; live?: any }) {
  const failed = live?.status === "failed";
  return (
    <div className="panel min-w-0 animate-in fade-in-50 duration-300">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2">
        <span className="panel-label truncate">{failed ? "Job failed" : "Job running"}</span>
        <span className="meta shrink-0 text-muted-foreground">JOB {scanId.slice(0, 8)}</span>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 p-4">
        <div className="grid h-12 w-12 shrink-0 place-items-center border border-border">
          {failed ? <ShieldQuestion className="h-6 w-6" /> : <Loader2 className="h-6 w-6 animate-spin" />}
        </div>
        <div className="min-w-0">
          <div className="text-lg font-black uppercase tracking-tight">{failed ? "Scan failed" : "Scan in progress"}</div>
          <div className="meta mt-1.5 break-all text-muted-foreground">{label}</div>
          <p className="meta mt-2 leading-relaxed text-muted-foreground">
            {failed
              ? live?.error_message || live?.explanation
              : "Queued and running in the background — the verdict streams in over realtime, you can keep working."}
          </p>
        </div>
      </div>
    </div>
  );
}

