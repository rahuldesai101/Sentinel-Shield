import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getStats } from "@/lib/scans.functions";
import { Shield, AlertTriangle, CheckCircle2, TrendingUp, ScanSearch, Activity, Flame, Target, Sparkles, ArrowRight } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, PieChart, Pie, Cell,
  AreaChart, Area, CartesianGrid, Legend, RadialBarChart, RadialBar,
} from "recharts";
import { formatDistanceToNow } from "date-fns";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Sentinel" }] }),
  component: Dashboard,
});

const RISK_ORDER = ["none", "low", "medium", "high", "critical"] as const;
const RISK_COLORS: Record<string, string> = {
  none: "oklch(0.72 0.14 155)",
  low: "oklch(0.62 0.17 155)",
  medium: "oklch(0.75 0.15 70)",
  high: "oklch(0.6 0.22 25)",
  critical: "oklch(0.5 0.25 15)",
};

const CHART_COLORS = [
  "oklch(0.55 0.2 265)",
  "oklch(0.6 0.22 25)",
  "oklch(0.75 0.15 70)",
  "oklch(0.55 0.15 200)",
  "oklch(0.62 0.17 155)",
  "oklch(0.65 0.18 320)",
  "oklch(0.55 0.19 40)",
];

const RANGES = [
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
] as const;

function Dashboard() {
  const fn = useServerFn(getStats);
  const navigate = useNavigate();
  const { data: raw = [], isLoading } = useQuery({ queryKey: ["stats"], queryFn: () => fn() });
  const [rangeKey, setRangeKey] = useState<"7" | "30" | "90">("30");
  const range = RANGES.find((r) => r.key === rangeKey)!;

  const cutoff = Date.now() - range.days * 86400000;
  const data = (raw as any[]).filter((r) => new Date(r.created_at).getTime() >= cutoff);

  const goHistory = (search: Record<string, string>) => {
    navigate({ to: "/history", search: search as any });
  };

  const total = data.length;
  const spamCount = data.filter((d) => d.is_spam).length;
  const safeCount = total - spamCount;
  const avgConfidence = total ? Math.round(data.reduce((a, d) => a + Number(d.confidence), 0) / total) : 0;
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
    key: level,
    value: data.filter((r: any) => String(r.risk_level).toLowerCase() === level).length,
  })).filter((r) => r.value > 0);

  const buckets = [
    { name: "0–20%", min: 0, max: 20 },
    { name: "21–40%", min: 21, max: 40 },
    { name: "41–60%", min: 41, max: 60 },
    { name: "61–80%", min: 61, max: 80 },
    { name: "81–100%", min: 81, max: 100 },
  ].map((b) => ({
    name: b.name,
    min: b.min,
    max: b.max,
    count: data.filter((r: any) => {
      const c = Number(r.confidence);
      return c >= b.min && c <= b.max;
    }).length,
  }));

  const detectionRate = total ? Math.round((spamCount / total) * 100) : 0;
  const radialData = [{ name: "Detection", value: detectionRate, fill: "var(--color-primary)" }];

  const hourly = Array.from({ length: 24 }).map((_, h) => ({
    hour: `${h.toString().padStart(2, "0")}h`,
    hourNum: h,
    scans: data.filter((r: any) => new Date(r.created_at).getHours() === h).length,
  }));

  const recent = data.slice(0, 5);

  const tooltipStyle = {
    background: "color-mix(in oklab, var(--color-popover) 90%, transparent)",
    border: "1px solid var(--color-border)",
    borderRadius: 12,
    fontSize: 12,
    backdropFilter: "blur(12px)",
    boxShadow: "0 8px 32px -8px rgba(0,0,0,0.3)",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-primary bg-primary/10 border border-primary/20 rounded-full px-3 py-1 mb-2">
            <Sparkles className="h-3 w-3" /> Live overview
          </div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-foreground/60 bg-clip-text">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Click any chart segment to drill into matching scans.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="glass rounded-xl p-1 flex gap-1">
            {RANGES.map((r) => (
              <button key={r.key} onClick={() => setRangeKey(r.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition ${rangeKey === r.key ? "bg-primary text-primary-foreground shadow" : "hover:bg-white/5"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <Link to="/scan" className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-chart-5 text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 shadow-lg shadow-primary/30">
            <ScanSearch className="h-4 w-4" /> New scan
          </Link>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatCard icon={Shield} label="Total scans" value={total} tone="primary" loading={isLoading} onClick={() => goHistory({})} />
        <StatCard icon={AlertTriangle} label="Spam detected" value={spamCount} tone="destructive" loading={isLoading} onClick={() => goHistory({ verdict: "spam" })} />
        <StatCard icon={CheckCircle2} label="Safe messages" value={safeCount} tone="success" loading={isLoading} onClick={() => goHistory({ verdict: "safe" })} />
        <StatCard icon={Flame} label="High-risk" value={highRiskCount} tone="warning" loading={isLoading} onClick={() => goHistory({ risk: "medium,high,critical" })} />
        <StatCard icon={TrendingUp} label="Avg confidence" value={`${avgConfidence}%`} tone="primary" loading={isLoading} />
      </div>

      {/* Scans over time */}
      <ChartCard title="Scans over time" subtitle={`Click a day to view its scans · Last ${range.days} days`} icon={Activity}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={days} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            onClick={(e: any) => { if (e?.activeLabel) { const d = days.find((x) => x.label === e.activeLabel); if (d) goHistory({ day: d.key }); } }}>
            <defs>
              <linearGradient id="gradSpam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="oklch(0.6 0.22 25)" stopOpacity={0.7} />
                <stop offset="100%" stopColor="oklch(0.6 0.22 25)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradSafe" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="oklch(0.62 0.17 155)" stopOpacity={0.6} />
                <stop offset="100%" stopColor="oklch(0.62 0.17 155)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} opacity={0.4} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval={Math.floor(range.days / 8)} tick={{ fill: "var(--color-muted-foreground)" }} />
            <YAxis tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: "var(--color-primary)", strokeWidth: 1, strokeDasharray: "3 3" }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area type="monotone" dataKey="safe" stroke="oklch(0.62 0.17 155)" strokeWidth={2} fill="url(#gradSafe)" name="Safe" className="cursor-pointer" />
            <Area type="monotone" dataKey="spam" stroke="oklch(0.6 0.22 25)" strokeWidth={2} fill="url(#gradSpam)" name="Spam" className="cursor-pointer" />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCard title="Top spam categories" subtitle="Click a bar to filter history" icon={Target}>
            {categories.length === 0 ? <EmptyState text="No spam detected yet" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categories} layout="vertical" margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" horizontal={false} opacity={0.4} />
                  <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} width={130} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-muted)", opacity: 0.3 }} />
                  <Bar dataKey="value" radius={[0, 8, 8, 0]} className="cursor-pointer"
                    onClick={(d: any) => goHistory({ category: d.name })}>
                    {categories.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Risk breakdown" subtitle="Click a slice" icon={Flame}>
          {riskCounts.length === 0 ? <EmptyState text="No data yet" /> : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={riskCounts} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3} strokeWidth={0}
                  className="cursor-pointer" onClick={(d: any) => goHistory({ risk: d.key })}>
                  {riskCounts.map((r) => <Cell key={r.key} fill={RISK_COLORS[r.key]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCard title="Confidence distribution" subtitle="Click a bucket to filter" icon={Target}>
            {total === 0 ? <EmptyState text="No scans yet" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buckets} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} opacity={0.4} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-muted)", opacity: 0.3 }} />
                  <Bar dataKey="count" fill="url(#confGrad)" radius={[8, 8, 0, 0]} className="cursor-pointer"
                    onClick={(d: any) => goHistory({ confMin: String(d.min), confMax: String(d.max) })} />
                  <defs>
                    <linearGradient id="confGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={1} />
                      <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.4} />
                    </linearGradient>
                  </defs>
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Detection rate" subtitle="Share flagged as spam" icon={Shield}>
          <div className="relative h-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart innerRadius="65%" outerRadius="100%" data={radialData} startAngle={90} endAngle={-270}>
                <RadialBar background dataKey="value" cornerRadius={12} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <div className="text-center">
                <div className="text-4xl font-bold bg-gradient-to-br from-primary to-chart-5 bg-clip-text text-transparent">{detectionRate}%</div>
                <div className="text-xs text-muted-foreground mt-1">{spamCount} of {total || 0}</div>
              </div>
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Activity by hour" subtitle="Click an hour to view its scans" icon={Activity} height={200}>
        {total === 0 ? <EmptyState text="No scans yet" /> : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} opacity={0.4} />
              <XAxis dataKey="hour" tickLine={false} axisLine={false} fontSize={10} interval={2} tick={{ fill: "var(--color-muted-foreground)" }} />
              <YAxis tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-muted)", opacity: 0.3 }} />
              <Bar dataKey="scans" fill="oklch(0.55 0.2 265)" radius={[6, 6, 0, 0]} className="cursor-pointer"
                onClick={(d: any) => goHistory({ hour: String(d.hourNum) })} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* Recent scans */}
      <div className="glass rounded-2xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Recent scans</h3>
          <Link to="/history" className="text-sm text-primary hover:underline inline-flex items-center gap-1">View all <ArrowRight className="h-3 w-3" /></Link>
        </div>
        {recent.length === 0 ? (
          <div className="mt-8 text-center py-12">
            <ScanSearch className="h-10 w-10 mx-auto text-muted-foreground/50" />
            <p className="mt-3 text-sm text-muted-foreground">No scans yet.</p>
            <Link to="/scan" className="mt-4 inline-block text-sm text-primary hover:underline">Run your first scan</Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-white/5">
            {recent.map((r: any) => (
              <li key={r.created_at} className="py-3 flex items-center gap-3">
                <div className={`h-2 w-2 rounded-full ${r.is_spam ? "bg-destructive shadow-sm shadow-destructive" : "bg-success shadow-sm shadow-success"}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">{r.category}</div>
                  <div className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })} · {Math.round(Number(r.confidence))}% confidence</div>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full ${r.is_spam ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{r.is_spam ? "Spam" : "Safe"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, icon: Icon, children, height = 280 }: { title: string; subtitle?: string; icon?: any; children: React.ReactNode; height?: number }) {
  return (
    <div className="glass rounded-2xl p-5 h-full relative overflow-hidden">
      <div className="absolute -top-20 -right-20 h-40 w-40 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
      <div className="flex items-start justify-between gap-3 mb-4 relative">
        <div>
          <h3 className="font-semibold text-sm">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        {Icon && <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary grid place-items-center shrink-0 border border-primary/20"><Icon className="h-4 w-4" /></div>}
      </div>
      <div style={{ height }} className="relative">{children}</div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="h-full grid place-items-center text-sm text-muted-foreground">{text}</div>;
}

function StatCard({ icon: Icon, label, value, tone, loading, onClick }: { icon: any; label: string; value: React.ReactNode; tone: "primary" | "success" | "destructive" | "warning"; loading: boolean; onClick?: () => void }) {
  const toneCls =
    tone === "success" ? "bg-success/10 text-success border-success/20" :
    tone === "destructive" ? "bg-destructive/10 text-destructive border-destructive/20" :
    tone === "warning" ? "bg-warning/10 text-warning border-warning/20" :
    "bg-primary/10 text-primary border-primary/20";
  return (
    <button onClick={onClick} disabled={!onClick} className="glass glass-hover rounded-2xl p-5 text-left disabled:cursor-default disabled:hover:translate-y-0 group relative overflow-hidden">
      <div className="flex items-center gap-3">
        <div className={`h-10 w-10 rounded-xl grid place-items-center border ${toneCls}`}><Icon className="h-4 w-4" /></div>
        <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-medium">{label}</div>
      </div>
      <div className="mt-3 text-3xl font-bold">{loading ? <span className="inline-block h-8 w-16 bg-muted rounded animate-pulse" /> : value}</div>
      {onClick && <div className="mt-1 text-[10px] text-muted-foreground group-hover:text-primary inline-flex items-center gap-1 transition">Drill in <ArrowRight className="h-2.5 w-2.5" /></div>}
    </button>
  );
}
