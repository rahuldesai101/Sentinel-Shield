// Community Threat Graph — privacy-preserving fingerprints.
//
// Nothing that leaves this module can be reversed into the original message:
// we only ever broadcast SHA-256 hashes plus a coarse, non-identifying label.

import type { SupabaseClient } from "@supabase/supabase-js";

async function sha256(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Aggressively normalize so trivial scammer mutations still collide. */
export function normalizeForHash(content: string): string {
  return content
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " url ")
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, " ")
    .replace(/\d+/g, "#")
    .replace(/[^a-z#\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ThreatFingerprints {
  /** Primary content fingerprint for this scan. */
  content: string;
  /** Every hash worth looking up (content + domains + urls). */
  all: string[];
  domains: { host: string; hash: string }[];
}

export async function fingerprint(content: string, domains: string[], urls: string[]): Promise<ThreatFingerprints> {
  const normalized = normalizeForHash(content);
  const contentHash = await sha256(`content:${normalized}`);
  const domainHashes = await Promise.all(
    [...new Set(domains)].slice(0, 12).map(async (host) => ({ host, hash: await sha256(`domain:${host}`) })),
  );
  const urlHashes = await Promise.all(
    [...new Set(urls)].slice(0, 12).map((u) => sha256(`url:${u.toLowerCase().replace(/[?#].*$/, "")}`)),
  );
  return {
    content: contentHash,
    domains: domainHashes,
    all: [contentHash, ...domainHashes.map((d) => d.hash), ...urlHashes],
  };
}

export interface GraphHit {
  pattern_hash: string;
  signature_type: string;
  signature_preview: string;
  category: string;
  risk_level: string;
  threat_score: number;
  sightings: number;
  confirmations: number;
  disputes: number;
}

/** Score at or above which a community signature blocks before any LLM call. */
export const BLOCK_THRESHOLD = 65;

/** Single indexed RPC round-trip — the pre-LLM interception step. */
export async function lookupGraph(supabase: SupabaseClient<any>, hashes: string[]): Promise<GraphHit[]> {
  if (!hashes.length) return [];
  const { data, error } = await supabase.rpc("lookup_threat_hashes", { _hashes: hashes });
  if (error) return [];
  return (data ?? []) as GraphHit[];
}

export function strongestHit(hits: GraphHit[]): GraphHit | null {
  const blocking = hits.filter((h) => Number(h.threat_score) >= BLOCK_THRESHOLD);
  if (!blocking.length) return null;
  return blocking.reduce((a, b) => (Number(b.threat_score) > Number(a.threat_score) ? b : a));
}

/** Push a critical verdict into the shared index. Never throws. */
export async function broadcast(
  supabase: SupabaseClient<any>,
  args: { hash: string; signature_type: string; preview: string; category: string; risk_level: string },
): Promise<void> {
  try {
    await supabase.rpc("broadcast_threat", {
      _hash: args.hash,
      _signature_type: args.signature_type,
      _preview: args.preview,
      _category: args.category,
      _risk_level: args.risk_level,
    });
  } catch {
    /* the graph is best-effort; a scan must never fail because of it */
  }
}
