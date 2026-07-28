import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { listScans, deleteScan, clearScans } from "@/lib/scans.functions";
import { toast } from "sonner";
import { Search, Trash2, Download, AlertTriangle, CheckCircle2, ScanSearch, X, Filter } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const searchSchema = z.object({
  q: fallback(z.string(), "").default(""),
  verdict: fallback(z.enum(["all", "spam", "safe"]), "all").default("all"),
  category: fallback(z.string(), "").default(""),
  risk: fallback(z.string(), "").default(""), // comma-separated levels
  day: fallback(z.string(), "").default(""), // YYYY-MM-DD
  hour: fallback(z.string(), "").default(""), // 0-23
  confMin: fallback(z.string(), "").default(""),
  confMax: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({ meta: [{ title: "History — Sentinel" }] }),
  validateSearch: zodValidator(searchSchema),
  component: HistoryPage,
});

function HistoryPage() {
  const list = useServerFn(listScans);
  const del = useServerFn(deleteScan);
  const clr = useServerFn(clearScans);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();

  const { data = [], isLoading } = useQuery({ queryKey: ["scans"], queryFn: () => list() });
  const [query, setQuery] = useState(search.q);

  const riskSet = useMemo(() => new Set(search.risk ? search.risk.split(",") : []), [search.risk]);

  const filtered = useMemo(() => {
    return (data as any[]).filter((r) => {
      if (search.verdict === "spam" && !r.is_spam) return false;
      if (search.verdict === "safe" && r.is_spam) return false;
      if (search.category && r.category !== search.category) return false;
      if (riskSet.size && !riskSet.has(String(r.risk_level).toLowerCase())) return false;
      if (search.day && r.created_at.slice(0, 10) !== search.day) return false;
      if (search.hour && new Date(r.created_at).getHours() !== Number(search.hour)) return false;
      if (search.confMin && Number(r.confidence) < Number(search.confMin)) return false;
      if (search.confMax && Number(r.confidence) > Number(search.confMax)) return false;
      const q = query.toLowerCase();
      if (!q) return true;
      return r.input_preview.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || r.explanation.toLowerCase().includes(q);
    });
  }, [data, query, search, riskSet]);

  const deleteMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } as any }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["scans"] }); qc.invalidateQueries({ queryKey: ["stats"] }); toast.success("Deleted"); },
  });

  const clearMut = useMutation({
    mutationFn: () => clr(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["scans"] }); qc.invalidateQueries({ queryKey: ["stats"] }); toast.success("History cleared"); },
  });

  const exportCsv = () => {
    const rows = [["Date", "Type", "Verdict", "Category", "Risk", "Confidence", "Preview", "Explanation"]];
    (filtered as any[]).forEach((r) => rows.push([
      new Date(r.created_at).toISOString(),
      r.input_type, r.is_spam ? "Spam" : "Safe", r.category, r.risk_level,
      String(r.confidence), r.input_preview.replace(/\n/g, " "), r.explanation.replace(/\n/g, " "),
    ]));
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sentinel-scans-${Date.now()}.csv`;
    a.click();
  };

  const setSearch = (patch: Partial<z.infer<typeof searchSchema>>) => {
    navigate({ to: "/history", search: (prev: any) => ({ ...prev, ...patch }) as any });
  };
  const clearAllFilters = () => navigate({ to: "/history", search: {} as any });

  const activeFilters: { label: string; onRemove: () => void }[] = [];
  if (search.verdict !== "all") activeFilters.push({ label: `Verdict: ${search.verdict}`, onRemove: () => setSearch({ verdict: "all" }) });
  if (search.category) activeFilters.push({ label: `Category: ${search.category}`, onRemove: () => setSearch({ category: "" }) });
  if (search.risk) activeFilters.push({ label: `Risk: ${search.risk}`, onRemove: () => setSearch({ risk: "" }) });
  if (search.day) activeFilters.push({ label: `Day: ${search.day}`, onRemove: () => setSearch({ day: "" }) });
  if (search.hour) activeFilters.push({ label: `Hour: ${search.hour}:00`, onRemove: () => setSearch({ hour: "" }) });
  if (search.confMin || search.confMax) activeFilters.push({ label: `Confidence: ${search.confMin || 0}–${search.confMax || 100}%`, onRemove: () => setSearch({ confMin: "", confMax: "" }) });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-foreground/60 bg-clip-text">History</h1>
          <p className="text-sm text-muted-foreground mt-1">All your past scans, filtered and searchable.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCsv} disabled={!filtered.length} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-xl glass glass-hover disabled:opacity-50">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button onClick={() => { if (confirm("Delete all scan history?")) clearMut.mutate(); }} disabled={!data.length} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-xl border border-destructive/50 text-destructive hover:bg-destructive/10 disabled:opacity-50">
            <Trash2 className="h-4 w-4" /> Clear all
          </button>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search scans..." className="w-full rounded-xl glass pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
        </div>
        {(["all", "spam", "safe"] as const).map((f) => (
          <button key={f} onClick={() => setSearch({ verdict: f })}
            className={`px-4 py-2 text-sm rounded-xl capitalize transition ${search.verdict === f ? "bg-gradient-to-r from-primary to-chart-5 text-primary-foreground shadow-lg shadow-primary/30" : "glass glass-hover"}`}>
            {f}
          </button>
        ))}
      </div>

      {activeFilters.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap glass rounded-xl p-3">
          <Filter className="h-4 w-4 text-primary" />
          <span className="text-xs text-muted-foreground">Filters:</span>
          {activeFilters.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
              {f.label}
              <button onClick={f.onRemove} className="hover:text-destructive"><X className="h-3 w-3" /></button>
            </span>
          ))}
          <button onClick={clearAllFilters} className="ml-auto text-xs text-muted-foreground hover:text-foreground underline">Clear all</button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {[1,2,3].map(i => <div key={i} className="h-20 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <ScanSearch className="h-10 w-10 mx-auto text-muted-foreground/50" />
          <p className="mt-3 text-sm text-muted-foreground">{data.length === 0 ? "No scans yet." : "No scans match your filters."}</p>
          {activeFilters.length > 0 && <button onClick={clearAllFilters} className="mt-3 text-sm text-primary hover:underline">Clear filters</button>}
        </div>
      ) : (
        <>
          <div className="text-xs text-muted-foreground">{filtered.length} scan{filtered.length !== 1 ? "s" : ""}</div>
          <div className="space-y-3">
            {filtered.map((r: any) => (
              <details key={r.id} className="group glass glass-hover rounded-xl overflow-hidden">
                <summary className="cursor-pointer p-4 flex items-center gap-4 list-none">
                  <div className={`h-10 w-10 rounded-xl grid place-items-center shrink-0 border ${r.is_spam ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-success/10 text-success border-success/20"}`}>
                    {r.is_spam ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{r.category}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted capitalize">{r.input_type}</span>
                      <span className="text-xs text-muted-foreground">{Math.round(Number(r.confidence))}%</span>
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-0.5">{r.input_preview}</div>
                  </div>
                  <div className="text-xs text-muted-foreground shrink-0 hidden sm:block">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</div>
                  <button onClick={(e) => { e.preventDefault(); deleteMut.mutate(r.id); }} className="p-1.5 rounded hover:bg-destructive/10 hover:text-destructive text-muted-foreground">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </summary>
                <div className="px-4 pb-4 pt-1 border-t border-white/5 space-y-3 text-sm">
                  <div>
                    <div className="text-xs uppercase tracking-wide font-semibold text-muted-foreground mb-1">Content</div>
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs bg-background/50 border rounded-lg p-3 max-h-40 overflow-auto">{r.input_full || r.input_preview}</pre>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide font-semibold text-muted-foreground mb-1">Explanation</div>
                    <p>{r.explanation}</p>
                  </div>
                  {r.suspicious_phrases?.length > 0 && (
                    <div>
                      <div className="text-xs uppercase tracking-wide font-semibold text-muted-foreground mb-1">Suspicious phrases</div>
                      <div className="flex flex-wrap gap-1.5">
                        {r.suspicious_phrases.map((p: string, i: number) => (
                          <span key={i} className="text-xs px-2 py-0.5 rounded bg-destructive/10 text-destructive font-mono">"{p}"</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {r.suggested_actions?.length > 0 && (
                    <div>
                      <div className="text-xs uppercase tracking-wide font-semibold text-muted-foreground mb-1">Suggested actions</div>
                      <ul className="list-disc list-inside space-y-0.5">
                        {r.suggested_actions.map((a: string, i: number) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
