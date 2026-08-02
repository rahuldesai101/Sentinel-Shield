import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { lazy, memo, Suspense, useCallback, useMemo, useState } from "react";
import { getStats } from "@/lib/scans.functions";
import { Shield, AlertTriangle, CheckCircle2, TrendingUp, ScanSearch, Flame, ArrowRight, ThumbsDown, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ChartsSkeleton } from "@/components/dashboard-charts";

const DashboardCharts = lazy(() => import("@/components/dashboard-charts"));

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Sentinel" }] }),
  component: Dashboard,
});

const RISK_ORDER = ["none", "low", "medium", "high", "critical"] as const;

const RANGES = [
  { key: "7", label: "7D", days: 7 },
  { key: "30", label: "30D", days: 30 },
  { key: "90", label: "90D", days: 90 },
] as const;

const BUCKET_DEFS = [
  { name: "0–20%", min: 0, max: 20 },
  { name: "21–40%", min: 21, max: 40 },
  { name: "41–60%", min: 41, max: 60 },
  { name: "61–80%", min: 61, max: 80 },
  { name: "81–100%", min: 81, max: 100 },
];

function Dashboard() {
  const fn = useServerFn(getStats);
  const navigate = useNavigate();
  const { data: raw = [], isLoading } = useQuery({ queryKey: ["stats"], queryFn: () => fn() });
  const [rangeKey, setRangeKey] = useState<"7" | "30" | "90">("30");
  const range = RANGES.find((r) => r.key === rangeKey)!;

  const goHistory = useCallback(
    (search: Record<string, string>) => navigate({ to: "/history", search: search as any }),
    [navigate],
  );

  // All derived analytics are computed once per (data, range) change so
  // unrelated state (range buttons, hovers, route state) never re-crunches them.
  const stats = useMemo(() => {
    const cutoff = Date.now() - range.days * 86400000;
    const data = (raw as any[]).filter((r) => new Date(r.created_at).getTime() >= cutoff);

    const total = data.length;
    const spamCount = data.filter((d) => d.is_spam).length;
    const safeCount = total - spamCount;
    const avgConfidence = total ? Math.round(data.reduce((a, d) => a + Number(d.confidence), 0) / total) : 0;
    const falsePositives = data.filter((d) => d.is_false_positive === true).length;
    const pendingCount = data.filter((d) => d.status === "pending").length;
    const highRiskCount = data.filter((d) => ["medium", "high", "critical"].includes(String(d.risk_level).toLowerCase())).length;

    const days = Array.from({ length: range.days }).map((_, i) => {
      const d = new Date(Date.now() - (range.days - 1 - i) * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const scans = data.filter((r: any) => r.created_at.slice(0, 10) === key);
      return {
        key,
        label,
        total: scans.length,
        spam: scans.filter((s: any) => s.is_spam).length,
        safe: scans.filter((s: any) => !s.is_spam).length,
      };
    });

    const categories = Object.entries(
      data.filter((d) => d.is_spam).reduce((acc: Record<string, number>, r: any) => {
        acc[r.category] = (acc[r.category] || 0) + 1;
        return acc;
      }, {}),
    )
      .map(([name, value]) => ({ name, value: value as number }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const riskCounts = RISK_ORDER.map((level) => ({
      name: level.charAt(0).toUpperCase() + level.slice(1),
      key: level as string,
      value: data.filter((r: any) => String(r.risk_level).toLowerCase() === level).length,
    })).filter((r) => r.value > 0);

    const buckets = BUCKET_DEFS.map((b) => ({
      ...b,
      count: data.filter((r: any) => {
        const c = Number(r.confidence);
        return c >= b.min && c <= b.max;
      }).length,
    }));

    const hourly = Array.from({ length: 24 }).map((_, h) => ({
      hour: `${h.toString().padStart(2, "0")}h`,
      hourNum: h,
      scans: data.filter((r: any) => new Date(r.created_at).getHours() === h).length,
    }));

    return {
      total, spamCount, safeCount, avgConfidence, falsePositives, pendingCount, highRiskCount,
      days, categories, riskCounts, buckets, hourly,
      detectionRate: total ? Math.round((spamCount / total) * 100) : 0,
      recent: data.slice(0, 5),
    };
  }, [raw, range.days]);

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <header className="grid grid-cols-1 gap-4 border-b border-border pb-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <div className="panel-label text-muted-foreground">Live overview</div>
          <h1 className="display-page mt-2">Dashboard</h1>
          <p className="meta mt-2 text-muted-foreground">Click any chart segment to drill into matching scans.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border border-border">
            {RANGES.map((r) => (
              <button
                key={r.key}
                onClick={() => setRangeKey(r.key)}
                className={`min-h-11 px-4 font-mono text-[0.7rem] font-bold uppercase tracking-[0.16em] transition-colors ${rangeKey === r.key ? "mono-invert" : "glass-hover"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Link to="/scan" preload="intent" className="btn-mono">
            <ScanSearch className="h-4 w-4" /> New scan
          </Link>
        </div>
      </header>

      {/* Stat grid — modular glass metric panels */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard icon={Shield} tone="neon" label="Total scans" value={stats.total} loading={isLoading} onClick={() => goHistory({})} />
        <StatCard icon={AlertTriangle} tone="destructive" label="Spam detected" value={stats.spamCount} loading={isLoading} onClick={() => goHistory({ verdict: "spam" })} />
        <StatCard icon={CheckCircle2} tone="success" label="Safe messages" value={stats.safeCount} loading={isLoading} onClick={() => goHistory({ verdict: "safe" })} />
        <StatCard icon={Flame} tone="warning" label="High-risk" value={stats.highRiskCount} loading={isLoading} onClick={() => goHistory({ risk: "medium,high,critical" })} />
        <StatCard icon={TrendingUp} tone="violet" label="Avg confidence" value={`${stats.avgConfidence}%`} loading={isLoading} />
        <StatCard icon={ThumbsDown} tone="warning" label="Reported wrong" value={stats.falsePositives} loading={isLoading} onClick={() => goHistory({})} />
        <StatCard icon={Loader2} tone="neon" label="In progress" value={stats.pendingCount} loading={isLoading} onClick={() => goHistory({})} />
      </section>

      <Suspense fallback={<ChartsSkeleton />}>
        <DashboardCharts
          days={stats.days}
          rangeDays={range.days}
          categories={stats.categories}
          riskCounts={stats.riskCounts}
          buckets={stats.buckets}
          hourly={stats.hourly}
          total={stats.total}
          spamCount={stats.spamCount}
          detectionRate={stats.detectionRate}
          goHistory={goHistory}
        />
      </Suspense>

      {/* Recent scans */}
      <section className="panel">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
          <h2 className="panel-label truncate">Recent scans</h2>
          <Link to="/history" preload="intent" className="inline-flex shrink-0 items-center gap-1 font-mono text-[0.65rem] font-bold uppercase tracking-[0.16em] hover:underline">
            View all <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {stats.recent.length === 0 ? (
          <div className="px-4 py-12 text-center sm:px-5">
            <ScanSearch className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="meta mt-3 text-muted-foreground">No scans yet.</p>
            <Link to="/scan" preload="intent" className="mt-4 inline-block font-mono text-[0.7rem] font-bold uppercase tracking-[0.16em] underline">Run your first scan</Link>
          </div>
        ) : (
          <ul>
            {stats.recent.map((r: any) => (
              <li key={r.created_at} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/50 px-4 py-3 last:border-b-0 sm:px-5">
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-bold uppercase tracking-[0.1em]">{r.category}</div>
                  <div className="meta mt-1 text-muted-foreground">
                    {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })} · {Math.round(Number(r.confidence))}% conf
                  </div>
                </div>
                <span className={r.is_spam ? "status-token-solid" : "status-token"}>{r.is_spam ? "[SPAM]" : "[SAFE]"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const StatCard = memo(function StatCard({
  icon: Icon, label, value, loading, onClick, tone = "neon",
}: { icon: any; label: string; value: React.ReactNode; loading: boolean; onClick?: () => void; tone?: "neon" | "violet" | "success" | "destructive" | "warning" }) {
  const toneVar = tone === "neon" ? "var(--neon)" : tone === "violet" ? "var(--violet)" : `var(--${tone})`;
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="panel gpu-layer group flex min-h-[112px] min-w-0 flex-col justify-between gap-3 p-4 text-left transition-transform duration-150 hover:-translate-y-0.5 disabled:cursor-default disabled:hover:translate-y-0 sm:p-5"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md"
          style={{ background: `color-mix(in oklab, ${toneVar} 16%, transparent)`, color: toneVar }}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="panel-label truncate text-muted-foreground">{label}</div>
      </div>
      <div className="min-w-0 truncate font-mono text-2xl font-bold leading-none tabular-nums tracking-tight lg:text-3xl">
        {loading ? <span className="inline-block h-7 w-14 animate-pulse rounded bg-white/10" /> : value}
      </div>
    </button>
  );
});
