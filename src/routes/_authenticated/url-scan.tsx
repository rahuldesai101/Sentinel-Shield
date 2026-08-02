import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { startUrlScan, runUrlScan } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { useScanRealtime } from "@/hooks/use-scan-realtime";
import { PendingScanCard } from "@/components/pending-scan-card";
import { toast } from "sonner";
import { Globe, Loader2, ShieldCheck, ShieldAlert, Calendar, Lock, LockOpen, Server, CheckCircle2 } from "lucide-react";
import { ThreatGraphBadge, ActiveDefenseTrigger } from "@/components/active-defense-trigger";

export const Route = createFileRoute("/_authenticated/url-scan")({
  head: () => ({ meta: [{ title: "URL Reputation — Sentinel" }] }),
  component: UrlScanPage,
});

type Result = Awaited<ReturnType<typeof runUrlScan>>;

function UrlScanPage() {
  const start = useServerFn(startUrlScan);
  const run = useServerFn(runUrlScan);
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const live = useScanRealtime(pendingId, () => {
    qc.invalidateQueries({ queryKey: ["scans"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  });

  const mut = useMutation({
    mutationFn: async (u: string) => {
      // 1. Instant, non-blocking acknowledgement: a pending record + job id.
      const { scan_id } = await start({ data: { url: u } as any });
      setPendingId(scan_id);
      qc.invalidateQueries({ queryKey: ["scans"] });
      // 2. Long-running analysis settles the record asynchronously; the UI is
      //    already interactive and realtime reports completion either way.
      return run({ data: { scan_id, url: u, ai: getAiConfig() } as any }) as Promise<Result>;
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

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let u = url.trim();
    if (!u) return toast.error("Enter a URL");
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try { new URL(u); } catch { return toast.error("Invalid URL"); }
    setResult(null);
    mut.mutate(u);
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground"><Globe className="h-3.5 w-3.5" /> Link reputation</div>
        <h1 className="display-page mt-2">URL Scanner</h1>
        <p className="meta mt-2 max-w-2xl text-muted-foreground">Domain age, SSL, and AI trust score for any link.</p>
      </header>

      <form onSubmit={submit} className="panel grid grid-cols-1 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL to scan" placeholder="https://example.com" className="field" />
        <button type="submit" disabled={mut.isPending} className="btn-mono">
          {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Scan URL
        </button>
      </form>

      {pendingId && !result && <PendingScanCard scanId={pendingId} label={url} live={live} />}
      {result && <UrlResult r={result} />}
    </div>
  );
}

function UrlResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  const trust = Math.round(r.trust_score);

  return (
    <div className="panel min-w-0 animate-in fade-in-50 duration-300">
      <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-border p-4 sm:p-6 ${bad ? "verdict-bad" : "verdict-good"}`}>
        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-md border ${bad ? "status-danger" : "status-safe"}`}>
          {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-black uppercase tracking-tighter sm:text-3xl">{r.verdict}</div>
          <div className="meta mt-1.5 break-all opacity-80">{r.url}</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className={bad ? "status-token status-danger" : "status-token"}>[{String(r.risk_level).toUpperCase()}]</span>
            <span className={bad ? "status-token status-danger" : "status-token"}>Trust {trust}/100</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 border-b border-border sm:grid-cols-3">
        <Metric icon={Calendar} label="Domain age" value={r.domain_age_days != null ? `${r.domain_age_days} days` : "Unknown"} sub={r.domain_created_at?.slice(0, 10) ?? r.domain} />
        <Metric icon={r.https ? Lock : LockOpen} label="SSL / HTTPS" value={r.https ? "Encrypted" : "Not encrypted"} sub={r.https ? "TLS active" : "Plain HTTP"} />
        <Metric icon={Server} label="Reachable" value={r.reachable ? `HTTP ${r.http_status}` : "Unreachable"} sub={r.server ?? "—"} />
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <ThreatGraphBadge verdict={r as any} />
        <ActiveDefenseTrigger verdict={r as any} />
        {r.reasons.length > 0 && (
          <Section title="Analysis">
            <ul className="space-y-1.5">
              {r.reasons.map((x: string, i: number) => (
                <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                  <span className="font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                  <span className="break-words">{x}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {r.red_flags.length > 0 && (
          <Section title="Red flags">
            <div className="flex flex-wrap gap-1.5">{r.red_flags.map((x: string, i: number) => <span key={i} className="status-token-solid">{x}</span>)}</div>
          </Section>
        )}
        {r.recommendations.length > 0 && (
          <Section title="Recommendations">
            <ul className="space-y-1.5">
              {r.recommendations.map((x: string, i: number) => (
                <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-words">{x}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value, sub }: { icon: any; label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border-b border-r border-border p-4 last:border-r-0 sm:border-b-0">
      <div className="panel-label flex items-center gap-2 text-muted-foreground"><Icon className="h-3.5 w-3.5 shrink-0" /> {label}</div>
      <div className="mt-2 truncate font-mono text-sm font-bold uppercase">{value}</div>
      {sub && <div className="meta mt-1 truncate text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h4 className="panel-label mb-2 text-muted-foreground">{title}</h4>
      {children}
    </div>
  );
}

