// Active-defense staging.
//
// IMPORTANT SAFETY BOUNDARY: Sentinel never sends automated traffic to a
// third-party endpoint. Auto-submitting data to an attacker's server would be
// unauthorised outbound activity from our infrastructure, is illegal in many
// jurisdictions, and can hit innocent hosts (scam kits are usually installed on
// compromised legitimate sites). Instead we *stage* a decoy identity plus a
// Sentinel-hosted canary, and the user decides whether to use it manually.

import type { SupabaseClient } from "@supabase/supabase-js";
import { generateHoneyPayload, type HoneypotStrategy } from "@/lib/honeypot";
import { defenseEligible } from "@/lib/scan-engine.server";

export interface DeployResult {
  ok: boolean;
  reason?: string;
  payload?: ReturnType<typeof generateHoneyPayload>;
  id?: string;
}

export async function stageCounterPayload(
  supabase: SupabaseClient<any>,
  userId: string,
  scanId: string,
  strategy: HoneypotStrategy,
  origin: string,
): Promise<DeployResult> {
  const { data: scan, error } = await supabase
    .from("scan_history")
    .select("id, is_spam, risk_level, category")
    .eq("id", scanId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!scan) return { ok: false, reason: "Scan not found." };
  if (!defenseEligible(scan as any)) {
    return { ok: false, reason: "Active defense is only available for critical phishing or scam verdicts." };
  }

  const payload = generateHoneyPayload(strategy, origin);

  const { data: row, error: insErr } = await supabase
    .from("honeypot_payloads")
    .insert({
      scan_id: scanId,
      user_id: userId,
      strategy,
      payload: payload as unknown as Record<string, unknown>,
      canary_token: payload.canary_token,
      status: "staged",
      notes: payload.notes,
    })
    .select("id")
    .single();
  if (insErr) throw new Error(insErr.message);

  await supabase
    .from("scan_history")
    .update({ defense_status: "staged", defense_strategy: strategy })
    .eq("id", scanId)
    .eq("user_id", userId);

  return { ok: true, payload, id: row.id as string };
}

export async function listCounterPayloads(supabase: SupabaseClient<any>, scanId: string) {
  const { data, error } = await supabase
    .from("honeypot_payloads")
    .select("*")
    .eq("scan_id", scanId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}
