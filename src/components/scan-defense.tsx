import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Network, ShieldAlert, Copy, Check, Radar, Beaker, Link2 } from "lucide-react";
import { getThreatGraphEntry, voteOnThreat, deployCounterPayload, getCounterPayloads } from "@/lib/scans.functions";

function isEligible(scan: any) {
  const risk = String(scan.risk_level ?? "").toLowerCase();
  const cat = String(scan.category ?? "").toLowerCase();
  return !!scan.is_spam && (risk === "critical" || cat.includes("phishing") || cat.includes("scam"));
}

export function ScanDefense({ scan }: { scan: any }) {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <ThreatConsensus scan={scan} />
      {isEligible(scan) && <ActiveDefense scan={scan} />}
    </div>
  );
}

/* ---------------- Community threat graph consensus ---------------- */

function ThreatConsensus({ scan }: { scan: any }) {
  const fetchEntry = useServerFn(getThreatGraphEntry);
  const vote = useServerFn(voteOnThreat);
  const qc = useQueryClient();
  const hash: string | null = scan.threat_hash ?? null;

  const { data: entry, isLoading } = useQuery({
    queryKey: ["threat-graph", hash],
    enabled: !!hash,
    queryFn: () => fetchEntry({ data: { hash: hash! } as any }),
  });

  const mut = useMutation({
    mutationFn: (v: "confirm" | "false_positive") => vote({ data: { hash: hash!, vote: v } as any }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["threat-graph", hash] });
      toast.success("Community score updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!hash) return null;

  const score = entry ? Math.round(Number((entry as any).threat_score)) : null;

  return (
    <div className="panel p-3">
      <div className="flex items-center gap-2">
        <Network className="h-3.5 w-3.5 text-[var(--neon)]" />
        <div className="panel-label text-muted-foreground">Community threat graph</div>
        {scan.blocked_by_graph && <span className="status-token status-neon ml-auto">Blocked pre-AI</span>}
      </div>

      <p className="meta mt-2 break-all text-muted-foreground">
        Fingerprint <span className="font-mono">{hash.slice(0, 24)}…</span>
      </p>

      {isLoading ? (
        <div className="mt-3 h-6 w-40 animate-pulse rounded bg-white/10" />
      ) : entry ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="status-token">Score {score}/100</span>
          <span className="status-token">{(entry as any).sightings} sightings</span>
          <span className="status-token">{(entry as any).confirmations} confirmed</span>
          <span className="status-token">{(entry as any).disputes} disputed</span>
        </div>
      ) : (
        <p className="meta mt-3 text-muted-foreground">
          Not yet indexed globally. Confirming a threat publishes this anonymized fingerprint to the network.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => mut.mutate("confirm")} disabled={mut.isPending} className="btn-mono-ghost">
          <ShieldAlert className="h-3.5 w-3.5" /> Confirm threat
        </button>
        <button onClick={() => mut.mutate("false_positive")} disabled={mut.isPending} className="btn-mono-ghost">
          <Radar className="h-3.5 w-3.5" /> Report false positive
        </button>
      </div>
    </div>
  );
}

/* ---------------- Honey-payload staging ---------------- */

function ActiveDefense({ scan }: { scan: any }) {
  const deploy = useServerFn(deployCounterPayload);
  const list = useServerFn(getCounterPayloads);
  const qc = useQueryClient();

  const { data: staged = [] } = useQuery({
    queryKey: ["honeypots", scan.id],
    queryFn: () => list({ data: { scanId: scan.id } as any }),
  });

  const mut = useMutation({
    mutationFn: (strategy: "form_spam" | "canary_link") =>
      deploy({
        data: {
          scanId: scan.id,
          strategy,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        } as any,
      }),
    onSuccess: (res: any) => {
      if (!res?.ok) return toast.error(res?.reason ?? "Could not stage payload");
      qc.invalidateQueries({ queryKey: ["honeypots", scan.id] });
      qc.invalidateQueries({ queryKey: ["scans"] });
      toast.success("Honey-payload staged");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="panel p-3">
      <div className="flex items-center gap-2">
        <Beaker className="h-3.5 w-3.5 text-[var(--violet)]" />
        <div className="panel-label text-muted-foreground">Active defense</div>
      </div>
      <p className="meta mt-2 text-muted-foreground">
        Generate disposable decoy data to poison this scammer's harvest. Sentinel stages it for you — it never
        auto-submits traffic to third-party servers.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => mut.mutate("form_spam")} disabled={mut.isPending} className="btn-mono-ghost">
          <Beaker className="h-3.5 w-3.5" /> Decoy identity
        </button>
        <button onClick={() => mut.mutate("canary_link")} disabled={mut.isPending} className="btn-mono-ghost">
          <Link2 className="h-3.5 w-3.5" /> Canary link
        </button>
      </div>

      {(staged as any[]).length > 0 && (
        <div className="mt-3 space-y-2">
          {(staged as any[]).slice(0, 3).map((p) => (
            <PayloadCard key={p.id} row={p} />
          ))}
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
    <div className="border border-[var(--hairline)] p-2.5">
      <div className="flex items-center gap-2">
        <span className="status-token">{row.strategy === "canary_link" ? "Canary" : "Decoy identity"}</span>
        <span className={`status-token ${row.status === "triggered" ? "status-neon" : ""}`}>{row.status}</span>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-1">
        {fields.filter(([, v]) => !!v).map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-2">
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
