import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { listScans, deleteScan, clearScans, submitScanFeedback } from "@/lib/scans.functions";
import { toast } from "sonner";
import { Search, Trash2, Download, AlertTriangle, CheckCircle2, ScanSearch, X, Filter, ThumbsUp, ThumbsDown } from "lucide-react";

import { formatDistanceToNow } from "date-fns";
import { ScanDefense } from "@/components/scan-defense";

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
    <div className="min-w-0 space-y-5">
      <header className="grid grid-cols-1 gap-4 border-b border-border pb-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <div className="panel-label text-muted-foreground">Audit log</div>
          <h1 className="display-page mt-2">History</h1>
          <p className="meta mt-2 text-muted-foreground">All past scans, filtered and searchable.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportCsv} disabled={!filtered.length} className="btn-mono-ghost">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button onClick={() => { if (confirm("Delete all scan history?")) clearMut.mutate(); }} disabled={!data.length} className="btn-mono-ghost">
            <Trash2 className="h-4 w-4" /> Clear all
          </button>
        </div>
      </header>

      {/* Filter bar — one structural block */}
      <section className="panel">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative min-w-0 border-b border-border sm:border-b-0 sm:border-r-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="SEARCH SCANS…"
              aria-label="Search scans"
              className="w-full min-h-12 bg-background pl-10 pr-3 font-mono text-xs uppercase tracking-[0.1em] outline-none placeholder:text-muted-foreground focus:bg-muted/40"
            />
          </div>
          <div className="flex">
            {(["all", "spam", "safe"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setSearch({ verdict: f })}
                className={`min-h-12 flex-1 border-r border-border px-4 font-mono text-[0.7rem] font-bold uppercase tracking-[0.16em] last:border-r-0 transition-colors ${search.verdict === f ? "mono-invert" : "glass-hover"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {activeFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2.5">
            <Filter className="h-3.5 w-3.5 shrink-0" />
            <span className="panel-label text-muted-foreground">Filters</span>
            {activeFilters.map((f, i) => (
              <span key={i} className="status-token gap-1.5">
                {f.label}
                <button onClick={f.onRemove} aria-label={`Remove ${f.label}`} className="no-min-target -mr-1 p-1"><X className="h-3 w-3" /></button>
              </span>
            ))}
            <button onClick={clearAllFilters} className="ml-auto font-mono text-[0.65rem] uppercase tracking-[0.16em] underline">Clear all</button>
          </div>
        )}
      </section>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse border border-border bg-muted" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel px-4 py-16 text-center">
          <ScanSearch className="mx-auto h-9 w-9 text-muted-foreground" />
          <p className="meta mt-4 text-muted-foreground">{data.length === 0 ? "No scans yet." : "No scans match your filters."}</p>
          {activeFilters.length > 0 && <button onClick={clearAllFilters} className="mt-4 font-mono text-[0.7rem] font-bold uppercase tracking-[0.16em] underline">Clear filters</button>}
        </div>
      ) : (
        <>
          <div className="panel-label text-muted-foreground">{filtered.length} record{filtered.length !== 1 ? "s" : ""}</div>
          <div className="border border-border">
            {filtered.map((r: any) => (
              <details key={r.id} className="group border-b border-border last:border-b-0">
                <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-3 hover:bg-muted/40 sm:p-4">
                  <div className="grid h-9 w-9 shrink-0 place-items-center border border-border">
                    {r.is_spam ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={r.is_spam ? "status-token-solid" : "status-token"}>[{String(r.risk_level || (r.is_spam ? "spam" : "safe")).toUpperCase()}]</span>
                      <span className="truncate font-mono text-xs font-bold uppercase tracking-[0.1em]">{r.category}</span>
                      <span className="status-token">{r.input_type}</span>
                      <span className="meta text-muted-foreground">{Math.round(Number(r.confidence))}%</span>
                    </div>
                    <div className="meta mt-1 truncate text-muted-foreground">{r.input_preview}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="meta hidden text-muted-foreground md:block">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</span>
                    <button onClick={(e) => { e.preventDefault(); deleteMut.mutate(r.id); }} aria-label="Delete scan" className="grid h-9 w-9 place-items-center border border-border glass-hover">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </summary>

                <div className="space-y-4 border-t border-border p-3 text-sm sm:p-4">
                  <Field label="Content">
                    <pre className="max-h-40 overflow-auto border border-border bg-muted/30 p-3 font-mono text-[0.7rem] leading-relaxed whitespace-pre-wrap break-words">{r.input_full || r.input_preview}</pre>
                  </Field>
                  <Field label="Explanation">
                    <p className="text-sm leading-relaxed break-words">{r.explanation}</p>
                  </Field>
                  {r.suspicious_phrases?.length > 0 && (
                    <Field label="Suspicious phrases">
                      <div className="flex flex-wrap gap-1.5">
                        {r.suspicious_phrases.map((p: string, i: number) => (
                          <span key={i} className="border border-border px-2 py-0.5 font-mono text-[0.7rem] break-all">"{p}"</span>
                        ))}
                      </div>
                    </Field>
                  )}
                  {r.suggested_actions?.length > 0 && (
                    <Field label="Suggested actions">
                      <ul className="space-y-1">
                        {r.suggested_actions.map((a: string, i: number) => (
                          <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                            <span className="font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                            <span className="break-words">{a}</span>
                          </li>
                        ))}
                      </ul>
                    </Field>
                  )}
                  <ScanFeedback scan={r} />
                  <ScanDefense scan={r} />
                </div>
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="panel-label mb-2 text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

function ScanFeedback({ scan }: { scan: any }) {
  const send = useServerFn(submitScanFeedback);
  const qc = useQueryClient();
  const [comments, setComments] = useState<string>(scan.feedback_comments ?? "");
  const [open, setOpen] = useState(false);

  const mut = useMutation({
    mutationFn: (payload: { is_false_positive: boolean | null; comments?: string }) =>
      send({ data: { id: scan.id, ...payload } as any }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scans"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Thanks — feedback recorded");
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const current = scan.is_false_positive as boolean | null | undefined;

  return (
    <div className="border border-border p-3">
      <div className="panel-label text-muted-foreground">Was this verdict correct?</div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          onClick={() => mut.mutate({ is_false_positive: false, comments: comments || undefined })}
          disabled={mut.isPending}
          className={`inline-flex min-h-10 items-center gap-1.5 border border-border px-3 font-mono text-[0.65rem] font-bold uppercase tracking-[0.14em] transition-colors glass-hover ${current === false ? "mono-invert" : ""}`}
        >
          <ThumbsUp className="h-3.5 w-3.5" /> Correct
        </button>
        <button
          onClick={() => mut.mutate({ is_false_positive: true, comments: comments || undefined })}
          disabled={mut.isPending}
          className={`inline-flex min-h-10 items-center gap-1.5 border border-border px-3 font-mono text-[0.65rem] font-bold uppercase tracking-[0.14em] transition-colors glass-hover ${current === true ? "mono-invert" : ""}`}
        >
          <ThumbsDown className="h-3.5 w-3.5" /> False positive
        </button>
        <button onClick={() => setOpen((v) => !v)} className="font-mono text-[0.65rem] uppercase tracking-[0.14em] underline">
          {open ? "Hide note" : scan.feedback_comments ? "Edit note" : "Add note"}
        </button>
        {current != null && (
          <button
            onClick={() => { setComments(""); mut.mutate({ is_false_positive: null }); }}
            disabled={mut.isPending}
            className="ml-auto font-mono text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground underline hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <input
            value={comments}
            maxLength={1000}
            onChange={(e) => setComments(e.target.value)}
            placeholder="What did we get wrong?"
            aria-label="Feedback note"
            className="field"
          />
          <button
            onClick={() => mut.mutate({ is_false_positive: current ?? true, comments })}
            disabled={mut.isPending || !comments.trim()}
            className="btn-mono"
          >
            Save
          </button>
        </div>
      )}
      {scan.feedback_comments && !open && (
        <p className="meta mt-2 text-muted-foreground">"{scan.feedback_comments}"</p>
      )}
    </div>
  );
}

