import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  listMyOrgs, createOrg, listOrgMembers, inviteMember, removeMember,
  listAttackVectors, generateSimulation, listSimulations, setSimulationStatus, deleteSimulation,
} from "@/lib/enterprise.functions";
import { getAiConfig } from "@/lib/ai-config";
import { SimulationDrill, type DrillSim } from "@/components/simulation-drill";
import { toast } from "sonner";
import {
  Building2, Plus, Users, UserPlus, Trash2, Target, Loader2, Play,
  Mail, MousePointerClick, Flag, ShieldHalf, Sparkles, Radar,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/simulations")({
  head: () => ({
    meta: [
      { title: "Phishing Range & Scam Simulator — Sentinel" },
      { name: "description", content: "Run synthetic phishing drills for your team, modelled on the attack vectors Sentinel actually detected, with open/click/report analytics and micro-training." },
      { property: "og:title", content: "Phishing Range & Scam Simulator — Sentinel" },
      { property: "og:description", content: "Multi-tenant security-awareness drills generated from real detected attack vectors." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SimulationsPage,
});

const CHANNELS = ["email", "sms", "voice", "chat"] as const;
const DIFFICULTIES = ["easy", "medium", "hard"] as const;
const ORG_KEY = "sentinel:org:active";

function pct(n: number, d: number) { return d > 0 ? Math.round((n / d) * 100) : 0; }

function SimulationsPage() {
  const qc = useQueryClient();
  const orgsFn = useServerFn(listMyOrgs);
  const createOrgFn = useServerFn(createOrg);
  const membersFn = useServerFn(listOrgMembers);
  const inviteFn = useServerFn(inviteMember);
  const removeFn = useServerFn(removeMember);
  const vectorsFn = useServerFn(listAttackVectors);
  const generateFn = useServerFn(generateSimulation);
  const simsFn = useServerFn(listSimulations);
  const statusFn = useServerFn(setSimulationStatus);
  const deleteFn = useServerFn(deleteSimulation);

  const [orgId, setOrgId] = useState<string | null>(null);
  const [newOrg, setNewOrg] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [vector, setVector] = useState<string>("");
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("email");
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>("medium");
  const [drill, setDrill] = useState<DrillSim | null>(null);

  const orgs = useQuery({ queryKey: ["orgs"], queryFn: () => orgsFn() });

  useEffect(() => {
    if (!orgs.data?.length) return;
    const saved = typeof window !== "undefined" ? localStorage.getItem(ORG_KEY) : null;
    setOrgId((cur) => cur ?? (orgs.data!.find((o) => o.id === saved)?.id ?? orgs.data![0]!.id));
  }, [orgs.data]);

  useEffect(() => { if (orgId) try { localStorage.setItem(ORG_KEY, orgId); } catch {} }, [orgId]);

  const active = orgs.data?.find((o) => o.id === orgId) ?? null;
  const isAdmin = active?.role === "admin";

  const members = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => membersFn({ data: { org_id: orgId! } as any }),
    enabled: !!orgId,
  });
  const vectors = useQuery({ queryKey: ["attack-vectors"], queryFn: () => vectorsFn() });
  const sims = useQuery({
    queryKey: ["simulations", orgId],
    queryFn: () => simsFn({ data: { org_id: orgId! } as any }),
    enabled: !!orgId,
  });

  useEffect(() => {
    if (!vector && vectors.data?.length) setVector(vectors.data[0]!.category);
  }, [vectors.data, vector]);

  const createOrgMut = useMutation({
    mutationFn: (name: string) => createOrgFn({ data: { name } as any }),
    onSuccess: (o: any) => { setNewOrg(""); setOrgId(o.id); qc.invalidateQueries({ queryKey: ["orgs"] }); toast.success(`Workspace "${o.name}" created`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const inviteMut = useMutation({
    mutationFn: () => inviteFn({ data: { org_id: orgId!, email, role } as any }),
    onSuccess: (r: any) => { setEmail(""); qc.invalidateQueries({ queryKey: ["org-members", orgId] }); toast.success(`${r.display_name} added`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => removeFn({ data: { membership_id: id } as any }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["org-members", orgId] }); toast.success("Member removed"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const genMut = useMutation({
    mutationFn: () => {
      const v = vectors.data?.find((x) => x.category === vector);
      return generateFn({
        data: { org_id: orgId!, vector_category: vector || "Phishing", vector_phrases: v?.phrases ?? [], channel, difficulty, ai: getAiConfig() } as any,
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["simulations", orgId] }); toast.success("Campaign generated"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMut = useMutation({
    mutationFn: (v: { id: string; status: "draft" | "active" | "closed" }) => statusFn({ data: { simulation_id: v.id, status: v.status } as any }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["simulations", orgId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { simulation_id: id } as any }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["simulations", orgId] }); toast.success("Campaign deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const memberCount = sims.data?.member_count ?? members.data?.length ?? 0;
  const all = sims.data?.simulations ?? [];
  const totals = all.reduce(
    (acc, s: any) => ({
      opened: acc.opened + s.stats.opened,
      clicked: acc.clicked + s.stats.clicked,
      reported: acc.reported + s.stats.reported,
      delivered: acc.delivered + s.stats.delivered,
    }),
    { opened: 0, clicked: 0, reported: 0, delivered: 0 },
  );

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground">
          <ShieldHalf className="h-3.5 w-3.5" /> Enterprise phishing range
        </div>
        <h1 className="display-page mt-2">Scam Simulator</h1>
        <p className="meta mt-2 max-w-2xl text-muted-foreground">
          Spin up a workspace, add your team, and generate inert phishing drills modelled on the attack vectors Sentinel
          actually detected. Every interaction is measured and answered with a micro-lesson.
        </p>
      </header>

      {/* Workspace selector */}
      <section className="panel p-4 sm:p-5">
        <h2 className="panel-label mb-3 flex items-center gap-2 text-muted-foreground"><Building2 className="h-3.5 w-3.5" /> Workspace</h2>
        {orgs.isLoading ? (
          <div className="flex items-center gap-2 meta text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading workspaces…</div>
        ) : (
          <>
            {!!orgs.data?.length && (
              <div className="mb-4 flex flex-wrap gap-2">
                {orgs.data.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setOrgId(o.id)}
                    className={`status-token gap-1.5 ${o.id === orgId ? "status-neon" : ""}`}
                  >
                    {o.name} · {o.role}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                value={newOrg}
                onChange={(e) => setNewOrg(e.target.value)}
                placeholder="New workspace name"
                maxLength={120}
                className="field min-h-11 min-w-0 flex-1"
              />
              <button
                onClick={() => newOrg.trim().length >= 2 ? createOrgMut.mutate(newOrg.trim()) : toast.error("Name must be at least 2 characters")}
                disabled={createOrgMut.isPending}
                className="btn-mono min-h-11 disabled:opacity-50"
              >
                {createOrgMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create
              </button>
            </div>
          </>
        )}
      </section>

      {!orgId ? (
        <div className="panel p-8 text-center">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="meta text-muted-foreground">Create a workspace to start running drills.</p>
        </div>
      ) : (
        <>
          {/* Roll-up analytics */}
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={Users} label="Employees" value={String(memberCount)} />
            <Stat icon={Mail} label="Open rate" value={`${pct(totals.opened, totals.delivered)}%`} sub={`${totals.opened}/${totals.delivered}`} />
            <Stat icon={MousePointerClick} label="Click rate" value={`${pct(totals.clicked, totals.delivered)}%`} sub={`${totals.clicked} compromised`} danger />
            <Stat icon={Flag} label="Report rate" value={`${pct(totals.reported, totals.delivered)}%`} sub={`${totals.reported} reported`} good />
          </section>

          {/* Members */}
          <section className="panel p-4 sm:p-5">
            <h2 className="panel-label mb-3 flex items-center gap-2 text-muted-foreground"><Users className="h-3.5 w-3.5" /> Team</h2>
            {isAdmin && (
              <div className="mb-4 flex flex-wrap gap-2">
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  type="email"
                  className="field min-h-11 min-w-0 flex-1"
                />
                <select value={role} onChange={(e) => setRole(e.target.value as any)} className="field min-h-11">
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <button onClick={() => inviteMut.mutate()} disabled={inviteMut.isPending || !email} className="btn-mono min-h-11 disabled:opacity-50">
                  {inviteMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Add
                </button>
              </div>
            )}
            <div className="space-y-2">
              {(members.data ?? []).map((m) => (
                <div key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs uppercase tracking-[0.1em]">{m.display_name ?? m.user_id.slice(0, 8)}{m.is_you ? " (you)" : ""}</div>
                    <div className="meta text-muted-foreground">{m.role}</div>
                  </div>
                  {isAdmin && !m.is_you && (
                    <button onClick={() => removeMut.mutate(m.id)} aria-label="Remove member" className="grid h-11 w-11 place-items-center rounded-md border border-[var(--hairline)] text-muted-foreground hover:text-[var(--destructive)]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {!members.data?.length && <p className="meta text-muted-foreground">No members yet.</p>}
            </div>
          </section>

          {/* Generator */}
          {isAdmin && (
            <section className="panel p-4 sm:p-5">
              <h2 className="panel-label mb-1 flex items-center gap-2 text-muted-foreground"><Radar className="h-3.5 w-3.5" /> Generate campaign from a detected vector</h2>
              <p className="meta mb-4 text-muted-foreground">Campaigns are fictional and inert — no live links, domains or payloads are produced.</p>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <select value={vector} onChange={(e) => setVector(e.target.value)} className="field min-h-11 min-w-0">
                  {vectors.data?.length ? (
                    vectors.data.map((v) => (
                      <option key={v.category} value={v.category}>{v.category} — {v.count} seen · {v.worst_risk}</option>
                    ))
                  ) : (
                    <option value="Phishing">Phishing (no detections yet)</option>
                  )}
                </select>
                <select value={channel} onChange={(e) => setChannel(e.target.value as any)} className="field min-h-11">
                  {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as any)} className="field min-h-11">
                  {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <button onClick={() => genMut.mutate()} disabled={genMut.isPending} className="btn-mono min-h-11 disabled:opacity-50">
                  {genMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate
                </button>
              </div>
            </section>
          )}

          {/* Campaigns */}
          <section className="space-y-3">
            <h2 className="panel-label flex items-center gap-2 text-muted-foreground"><Target className="h-3.5 w-3.5" /> Campaigns</h2>
            {sims.isLoading && <div className="panel p-6 meta text-muted-foreground">Loading campaigns…</div>}
            {!sims.isLoading && !all.length && (
              <div className="panel p-8 text-center">
                <Target className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                <p className="meta text-muted-foreground">No campaigns yet — generate one from a detected attack vector above.</p>
              </div>
            )}
            {all.map((s: any) => {
              const base = Math.max(s.stats.delivered, 1);
              return (
                <article key={s.id} className="panel min-w-0 p-4 sm:p-5">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-black uppercase tracking-tight">{s.name}</h3>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="status-token">{s.channel}</span>
                        <span className="status-token">{s.difficulty}</span>
                        <span className="status-token">{s.vector_category}</span>
                        <span className={`status-token ${s.status === "active" ? "status-neon" : ""}`}>{s.status}</span>
                      </div>
                      <p className="meta mt-2 break-words text-muted-foreground line-clamp-2">{s.subject}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-2">
                      <button onClick={() => setDrill(s as DrillSim)} className="btn-mono min-h-11"><Play className="h-4 w-4" /> Run drill</button>
                      {isAdmin && (
                        <>
                          <select
                            value={s.status}
                            onChange={(e) => statusMut.mutate({ id: s.id, status: e.target.value as any })}
                            className="field min-h-11"
                            aria-label="Campaign status"
                          >
                            <option value="draft">draft</option>
                            <option value="active">active</option>
                            <option value="closed">closed</option>
                          </select>
                          <button onClick={() => delMut.mutate(s.id)} aria-label="Delete campaign" className="grid h-11 w-11 place-items-center rounded-md border border-[var(--hairline)] text-muted-foreground hover:text-[var(--destructive)]">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <Bar label="Opened" value={s.stats.opened} total={base} tone="var(--neon)" />
                    <Bar label="Clicked" value={s.stats.clicked} total={base} tone="var(--destructive)" />
                    <Bar label="Reported" value={s.stats.reported} total={base} tone="var(--success)" />
                  </div>

                  {!!s.stats.mine.length && (
                    <p className="meta mt-3 text-muted-foreground">Your activity: {[...new Set(s.stats.mine)].join(" · ")}</p>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}

      {drill && (
        <SimulationDrill
          sim={drill}
          onClose={() => setDrill(null)}
          onEvent={() => qc.invalidateQueries({ queryKey: ["simulations", orgId] })}
        />
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, danger, good }: { icon: any; label: string; value: string; sub?: string; danger?: boolean; good?: boolean }) {
  return (
    <div className="panel min-w-0 p-4">
      <div className="panel-label flex items-center gap-2 text-muted-foreground"><Icon className="h-3.5 w-3.5" /> {label}</div>
      <div className={`mt-2 truncate font-mono text-2xl font-black tabular-nums ${danger ? "text-[var(--destructive)]" : good ? "text-[var(--success)]" : ""}`}>{value}</div>
      {sub && <div className="meta mt-1 truncate text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Bar({ label, value, total, tone }: { label: string; value: number; total: number; tone: string }) {
  const p = pct(value, total);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="panel-label text-muted-foreground">{label}</span>
        <span className="font-mono text-xs font-bold tabular-nums">{p}% <span className="opacity-60">({value})</span></span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-strong)]">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, p)}%`, background: tone }} />
      </div>
    </div>
  );
}
