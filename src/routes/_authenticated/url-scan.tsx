import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { analyzeUrl } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { toast } from "sonner";
import { Globe, Loader2, ShieldCheck, ShieldAlert, Calendar, Lock, LockOpen, Server, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/url-scan")({
  head: () => ({ meta: [{ title: "URL Reputation — Sentinel" }] }),
  component: UrlScanPage,
});

type Result = Awaited<ReturnType<typeof analyzeUrl>>;

function UrlScanPage() {
  const fn = useServerFn(analyzeUrl);
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const mut = useMutation({
    mutationFn: (u: string) => fn({ data: { url: u, ai: getAiConfig() } as any }),
    onSuccess: (r) => {
      setResult(r);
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
    mut.mutate(u);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Globe className="h-6 w-6 text-primary" /> URL Reputation Scanner</h1>
        <p className="text-sm text-muted-foreground">Domain age, SSL, and AI trust score for any link.</p>
      </div>

      <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" className="flex-1 rounded-md border bg-card px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring" />
        <button type="submit" disabled={mut.isPending} className="rounded-md bg-primary text-primary-foreground px-6 py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2">
          {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Scan URL
        </button>
      </form>

      {result && <UrlResult r={result} />}
    </div>
  );
}

function UrlResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  const trust = Math.round(r.trust_score);
  const trustColor = trust >= 70 ? "text-success" : trust >= 40 ? "text-warning" : "text-destructive";

  return (
    <div className="rounded-2xl border bg-card overflow-hidden animate-in fade-in-50 slide-in-from-bottom-2 duration-500">
      <div className={`p-6 border-b ${bad ? "bg-destructive/5 border-destructive/20" : "bg-success/5 border-success/20"}`}>
        <div className="flex items-start gap-4">
          <div className={`h-12 w-12 rounded-xl grid place-items-center ${bad ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"}`}>
            {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-2xl font-bold capitalize">{r.verdict}</div>
            <div className="mt-1 text-sm text-muted-foreground truncate">{r.url}</div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded-full bg-background border">Risk: {r.risk_level}</span>
              <span className={`px-2 py-1 rounded-full bg-background border font-semibold ${trustColor}`}>Trust: {trust}/100</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 p-6 border-b">
        <Metric icon={Calendar} label="Domain Age" value={r.domain_age_days != null ? `${r.domain_age_days} days` : "Unknown"} sub={r.domain_created_at?.slice(0, 10) ?? r.domain} />
        <Metric icon={r.https ? Lock : LockOpen} label="SSL / HTTPS" value={r.https ? "Encrypted" : "Not encrypted"} sub={r.https ? "TLS active" : "Plain HTTP"} warn={!r.https} />
        <Metric icon={Server} label="Reachable" value={r.reachable ? `HTTP ${r.http_status}` : "Unreachable"} sub={r.server ?? "—"} warn={!r.reachable} />
      </div>

      <div className="p-6 space-y-5 text-sm">
        {r.reasons.length > 0 && (
          <Section title="Analysis">
            <ul className="space-y-1.5">{r.reasons.map((x: string, i: number) => <li key={i} className="flex gap-2"><span className="text-muted-foreground">•</span>{x}</li>)}</ul>
          </Section>
        )}
        {r.red_flags.length > 0 && (
          <Section title="Red Flags">
            <div className="flex flex-wrap gap-2">{r.red_flags.map((x: string, i: number) => <span key={i} className="px-2 py-1 rounded-md bg-destructive/10 text-destructive text-xs">{x}</span>)}</div>
          </Section>
        )}
        {r.recommendations.length > 0 && (
          <Section title="Recommendations">
            <ul className="space-y-1.5">{r.recommendations.map((x: string, i: number) => <li key={i} className="flex items-start gap-2"><CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />{x}</li>)}</ul>
          </Section>
        )}
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value, sub, warn }: { icon: any; label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className={`h-3.5 w-3.5 ${warn ? "text-destructive" : ""}`} /> {label}</div>
      <div className={`mt-1 font-semibold ${warn ? "text-destructive" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground truncate">{sub}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-2">{title}</h4>
      {children}
    </div>
  );
}
