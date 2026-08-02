import { memo } from "react";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, PieChart, Pie, Cell,
  AreaChart, Area, CartesianGrid, Legend, RadialBarChart, RadialBar,
} from "recharts";
import { Activity, Flame, Shield, Target } from "lucide-react";

const NEON = "var(--neon)";
const VIOLET = "var(--violet)";

const CHART_COLORS = [
  "var(--neon)",
  "var(--violet)",
  "var(--success)",
  "var(--warning)",
  "var(--destructive)",
  "color-mix(in oklab, var(--neon) 55%, transparent)",
  "color-mix(in oklab, var(--violet) 55%, transparent)",
];

const RISK_COLORS: Record<string, string> = {
  none: "var(--success)",
  low: "var(--neon)",
  medium: "var(--warning)",
  high: "color-mix(in oklab, var(--destructive) 75%, var(--warning))",
  critical: "var(--destructive)",
};

const tooltipStyle = {
  background: "color-mix(in oklab, var(--popover) 88%, transparent)",
  border: "1px solid color-mix(in oklab, var(--neon) 45%, transparent)",
  borderRadius: 8,
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  textTransform: "uppercase" as const,
  letterSpacing: "0.08em",
  boxShadow: "0 8px 32px 0 rgba(0,0,0,0.37)",
  padding: "10px 12px",
  color: "var(--color-foreground)",
};
const axisTick = { fill: "var(--color-muted-foreground)", fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: 0.5 };
const gridStroke = "color-mix(in oklab, var(--color-foreground) 10%, transparent)";
const legendStyle = { fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase" as const };

export const ChartCard = memo(function ChartCard({
  title, subtitle, icon: Icon, children, height = 280,
}: { title: string; subtitle?: string; icon?: any; children: React.ReactNode; height?: number }) {
  return (
    <div className="panel flex h-full min-w-0 flex-col">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className="panel-label truncate">{title}</h3>
          {subtitle && <p className="meta mt-1.5 text-muted-foreground">{subtitle}</p>}
        </div>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--neon)]" />}
      </div>
      <div
        style={{ height: `clamp(200px, 38vh, ${height}px)`, minHeight: "200px", flex: "0 0 auto" }}
        className="min-w-0 overflow-hidden p-3 sm:p-4"
      >
        {children}
      </div>
    </div>
  );
});

function EmptyState({ text }: { text: string }) {
  return <div className="meta grid h-full place-items-center text-center text-muted-foreground">{text}</div>;
}

export type DashboardChartsProps = {
  days: { key: string; label: string; total: number; spam: number; safe: number }[];
  rangeDays: number;
  categories: { name: string; value: number }[];
  riskCounts: { name: string; key: string; value: number }[];
  buckets: { name: string; min: number; max: number; count: number }[];
  hourly: { hour: string; hourNum: number; scans: number }[];
  total: number;
  spamCount: number;
  detectionRate: number;
  goHistory: (search: Record<string, string>) => void;
};

/** Heavy Recharts surface — lazy-loaded and memoized so unrelated state never re-renders it. */
const DashboardCharts = memo(function DashboardCharts({
  days, rangeDays, categories, riskCounts, buckets, hourly, total, spamCount, detectionRate, goHistory,
}: DashboardChartsProps) {
  const radialData = [{ name: "Detection", value: detectionRate, fill: NEON }];

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <ChartCard title="Scans over time" subtitle={`Click a day · last ${rangeDays} days`} icon={Activity}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={days}
            margin={{ top: 10, right: 8, left: -22, bottom: 0 }}
            onClick={(e: any) => {
              if (e?.activeLabel) {
                const d = days.find((x) => x.label === e.activeLabel);
                if (d) goHistory({ day: d.key });
              }
            }}
          >
            <defs>
              <linearGradient id="gradSafe" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--neon)" stopOpacity={0.45} />
                <stop offset="100%" stopColor="var(--neon)" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradSpam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--destructive)" stopOpacity={0.5} />
                <stop offset="100%" stopColor="var(--destructive)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={gridStroke} strokeDasharray="3 6" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: gridStroke }} interval={Math.floor(rangeDays / 8)} tick={axisTick} />
            <YAxis tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: NEON, strokeWidth: 1, strokeDasharray: "4 4" }} />
            <Legend wrapperStyle={legendStyle} />
            <Area type="monotone" dataKey="safe" stroke={NEON} strokeWidth={2} fill="url(#gradSafe)" name="Safe" className="cursor-pointer"
              dot={false} isAnimationActive={false} activeDot={{ r: 4, fill: NEON, stroke: "var(--background)", strokeWidth: 2 }} />
            <Area type="monotone" dataKey="spam" stroke="var(--destructive)" strokeWidth={2} fill="url(#gradSpam)" name="Spam" className="cursor-pointer"
              dot={false} isAnimationActive={false} activeDot={{ r: 4, fill: "var(--destructive)", stroke: "var(--background)", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartCard title="Top spam categories" subtitle="Click a bar to filter history" icon={Target}>
            {categories.length === 0 ? <EmptyState text="No spam detected yet" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categories} layout="vertical" margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid stroke={gridStroke} horizontal={false} />
                  <XAxis type="number" tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} width={120} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: NEON, opacity: 0.1 }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} stroke="transparent" isAnimationActive={false} className="cursor-pointer"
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
                <Pie data={riskCounts} dataKey="value" nameKey="name" innerRadius={52} outerRadius={88} paddingAngle={0}
                  stroke="var(--background)" strokeWidth={2} isAnimationActive={false}
                  className="cursor-pointer" onClick={(d: any) => goHistory({ risk: d.key })}>
                  {riskCounts.map((r) => <Cell key={r.key} fill={RISK_COLORS[r.key]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={legendStyle} iconType="square" />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartCard title="Confidence distribution" subtitle="Click a bucket to filter" icon={Target}>
            {total === 0 ? <EmptyState text="No scans yet" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buckets} margin={{ top: 5, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} />
                  <YAxis tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: NEON, opacity: 0.1 }} />
                  <Bar dataKey="count" fill={NEON} stroke="transparent" radius={[4, 4, 0, 0]} isAnimationActive={false} className="cursor-pointer"
                    onClick={(d: any) => goHistory({ confMin: String(d.min), confMax: String(d.max) })} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Detection rate" subtitle="Share flagged as spam" icon={Shield}>
          <div className="relative h-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart innerRadius="68%" outerRadius="100%" data={radialData} startAngle={90} endAngle={-270}>
                <RadialBar background={{ fill: "color-mix(in oklab, var(--color-foreground) 7%, transparent)" }} dataKey="value" cornerRadius={8} fill={NEON} isAnimationActive={false} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
              <div className="min-w-0 text-center">
                <div className="truncate text-3xl font-black leading-none tracking-tight tabular-nums lg:text-4xl">{detectionRate}%</div>
                <div className="meta mt-2 truncate text-muted-foreground">{spamCount} / {total || 0}</div>
              </div>
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Activity by hour" subtitle="Click an hour to view its scans" icon={Activity} height={200}>
        {total === 0 ? <EmptyState text="No scans yet" /> : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={{ top: 5, right: 8, left: -22, bottom: 0 }}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="hour" tickLine={false} axisLine={{ stroke: gridStroke }} interval={2} tick={axisTick} />
              <YAxis tickLine={false} axisLine={{ stroke: gridStroke }} tick={axisTick} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: NEON, opacity: 0.1 }} />
              <Bar dataKey="scans" fill={VIOLET} radius={[3, 3, 0, 0]} isAnimationActive={false} className="cursor-pointer"
                onClick={(d: any) => goHistory({ hour: String(d.hourNum) })} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
    </div>
  );
});

export default DashboardCharts;

/** Instant skeleton frame shown while the chart chunk loads. */
export function ChartsSkeleton() {
  return (
    <div className="min-w-0 space-y-5 sm:space-y-6" aria-hidden>
      <div className="panel h-[300px] animate-pulse" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="panel h-[300px] animate-pulse lg:col-span-2" />
        <div className="panel h-[300px] animate-pulse" />
      </div>
      <div className="panel h-[220px] animate-pulse" />
    </div>
  );
}
