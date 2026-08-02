import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Beaker, Link2, Copy, Check, Network, Crosshair, ShieldAlert, Loader2 } from "lucide-react";
import { deployCounterPayload, getCounterPayloads } from "@/lib/scans.functions";

export interface VerdictLike {
  scan_id?: string | null;
  id?: string | null;
  is_spam?: boolean | null;
  risk_level?: string | null;
  category?: string | null;
  source?: string | null;
  graph_hit?: {
    signature_type: string;
    category: string;
    risk_level: string;
    threat_score: number;
    sightings: number;
    confirmations: number;
  } | null;
}

/** Active defense unlocks on the worst verdicts, on every scanner surface. */
export function defenseUnlocked(v: VerdictLike): boolean {
  const risk = String(v.risk_level ?? "").toLowerCase();
  const cat = String(v.category ?? "").toLowerCase();
  return risk === "critical" || risk === "high" || cat.includes("phishing") || cat.includes("scam");
}

/**
 * Glowing "Verified Threat Graph Match" badge — rendered on the live verdict
 * card whenever stage 0 answered the scan from the community index instead of
 * spending an LLM call.
 */
export function ThreatGraphBadge({ verdict }: { verdict: VerdictLike }) {
  if (verdict.source !== "community_threat_graph" && !verdict.graph_hit) return null;
  const hit = verdict.graph_hit;
  return (
    <div className="graph-match mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-md border p-3">
      <Network className="mt-0.5 h-4 w-4 shrink-0 text-[var(--neon)]" />
      <div className="min-w-0">
        <div className="font-mono text-[0.7rem] font-black uppercase tracking-[0.16em] text-[var(--neon)]">
          Verified Threat Graph Match
        </div>
        <p className="meta mt-1 break-words text-muted-foreground">
          Answered from the community index in milliseconds — no AI call was made.
        </p>
        {hit && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="status-token status-neon">Score {Math.round(Number(hit.threat_score))}/100</span>
            <span className="status-token">{hit.signature_type} signature</span>
            <span className="status-token">{hit.sightings} sightings</span>
            <span className="status-token">{hit.confirmations} confirmed</span>
          </div>
        )}
      </div>
    </div>
  );
}

const STRATEGIES = [
  {
    key: "form_spam" as const,
    label: "Generate Honey-Payload",
    icon: Beaker,
    blurb: "Fabricate a full decoy identity — Luhn-valid test card, sink mailbox, throwaway credentials.",
  },
  {
    key: "form_spam" as const,
    label: "Poison Scammer Form",
    icon: Crosshair,
    blurb: "Stage a fresh junk record to submit into the fraudulent form, degrading their database fidelity.",
    variant: "poison",
  },
  {
    key: "canary_link" as const,
    label: "Deploy Canary Trackers",
    icon: Link2,
    blurb: "Mint a Sentinel-hosted canary URL that logs a hit the moment the scammer opens it.",
  },
];

/**
 * Reusable counter-offensive panel shown directly under a live verdict on
 * scan, url-scan, qr-shield, file-scan and chat — no trip to History needed.
 */
export function ActiveDefenseTrigger({ verdict }: { verdict: VerdictLike }) {
  const scanId = (verdict.scan_id ?? verdict.id ?? null) as string | null;
  const deploy = useServerFn(deployCounterPayload);
  const list = useServerFn(getCounterPayloads);
  const qc = useQueryClient();
  const [pending, setPending] = useState<string | null>(null);

  const { data: staged = [] } = useQuery({
    queryKey: ["honeypots", scanId],
    enabled: !!scanId,
    queryFn: () => list({ data: { scanId: scanId! } as any }),
  });

  const mut = useMutation({
    mutationFn: (strategy: "form_spam" | "canary_link") =>
      deploy({
        data: {
          scanId: scanId!,
          strategy,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        } as any,
      }),
    onSuccess: (res: any) => {
      setPending(null);
      if (!res?.ok) return toast.error(res?.reason ?? "Could not stage payload");
      qc.invalidateQueries({ queryKey: ["honeypots", scanId] });
      qc.invalidateQueries({ queryKey: ["scans"] });
      toast.success("Counter-payload staged");
    },
    onError: (e: Error) => { setPending(null); toast.error(e.message); },
  });

  if (!scanId || !defenseUnlocked(verdict)) return null;

  return (
    <div className="panel min-w-0 border-[var(--violet)]/40 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-[var(--violet)]" />
        <div className="panel-label text-muted-foreground">Active defense</div>
        <span className="status-token ml-auto">{String(verdict.risk_level ?? "").toUpperCase()} risk unlocked</span>
      </div>
      <p className="meta mt-2 text-muted-foreground">
        Hit back from here. Sentinel stages the decoy material for you to use manually — it never sends automated
        traffic to a third-party server on your behalf.
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {STRATEGIES.map((s) => {
          const id = s.variant ?? s.key;
          return (
            <button
              key={s.label}
              onClick={() => { setPending(id); mut.mutate(s.key); }}
              disabled={mut.isPending}
              className="group min-w-0 rounded-md border border-border p-3 text-left transition-colors hover:border-[var(--violet)] disabled:opacity-50"
            >
              <span className="flex items-center gap-2 font-mono text-[0.7rem] font-black uppercase tracking-[0.12em]">
                {mut.isPending && pending === id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <s.icon className="h-3.5 w-3.5 text-[var(--violet)]" />}
                <span className="truncate">{s.label}</span>
              </span>
              <span className="meta mt-1.5 block break-words text-muted-foreground">{s.blurb}</span>
            </button>
          );
        })}
      </div>

      {(staged as any[]).length > 0 && (
        <div className="mt-3 space-y-2">
          {(staged as any[]).slice(0, 3).map((p) => <PayloadCard key={p.id} row={p} />)}
        </div>
      )}
    </div>
  );
}

function PayloadCard({ row }: { row: any }) {
  const [copied, setCopied] = useState<string | null>(null);
  const p = row.payload ?? {};
  const fields: [string, string][] =
    row.strategy === "canary_link"
      ? [["Canary URL", p.canary_url]]
      : [
          ["Name", p.full_name],
          ["Email", p.email],
          ["Phone", p.phone],
          ["Card", p.card_number],
          ["Expiry", `${p.card_expiry}  CVV ${p.card_cvv}`],
          ["Password", p.password],
        ];

  const copy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1200);
  };

  return (
    <div className="min-w-0 rounded-md border border-[var(--hairline)] p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="status-token">{row.strategy === "canary_link" ? "Canary" : "Decoy identity"}</span>
        <span className={`status-token ${row.status === "triggered" ? "status-neon" : ""}`}>{row.status}</span>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-1">
        {fields.filter(([, v]) => !!v).map(([label, value]) => (
          <div key={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-2">
            <dt className="meta text-muted-foreground">{label}</dt>
            <dd className="truncate font-mono text-[0.7rem]">{value}</dd>
            <button onClick={() => copy(label, value)} aria-label={`Copy ${label}`} className="no-min-target p-1">
              {copied === label ? <Check className="h-3 w-3 text-[var(--neon)]" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
        ))}
      </dl>
    </div>
  );
}
