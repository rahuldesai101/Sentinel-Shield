// Sliding-window rate limiter enforced at the server-function boundary,
// BEFORE any LLM call is made. Backed by a Postgres SECURITY DEFINER RPC
// (`public.check_rate_limit`) scoped to auth.uid(), so it works without any
// extra infrastructure and cannot be bypassed from the client.
import type { SupabaseClient } from "@supabase/supabase-js";

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;
  readonly status = 429;
  constructor(retryAfterSeconds: number, limit: number, windowSeconds: number) {
    super(
      `Rate limit reached — max ${limit} requests per ${windowSeconds}s. Try again in ${retryAfterSeconds}s.`,
    );
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const RATE_LIMITS = {
  scan: { limit: 20, windowSeconds: 60 },
  url_scan: { limit: 15, windowSeconds: 60 },
  file_scan: { limit: 10, windowSeconds: 60 },
  qr_scan: { limit: 15, windowSeconds: 60 },
  feedback: { limit: 30, windowSeconds: 60 },
  chat: { limit: 20, windowSeconds: 60 },
  voice_scan: { limit: 8, windowSeconds: 60 },
  simulation: { limit: 12, windowSeconds: 60 },
} as const;

export type RateLimitBucket = keyof typeof RATE_LIMITS;

export async function enforceRateLimit(
  supabase: SupabaseClient<any, any, any>,
  bucket: RateLimitBucket,
): Promise<{ remaining: number }> {
  const { limit, windowSeconds } = RATE_LIMITS[bucket];
  const { data, error } = await supabase.rpc("check_rate_limit", {
    _bucket: bucket,
    _limit: limit,
    _window_seconds: windowSeconds,
  });

  // Fail closed only on an explicit deny; an infrastructure error should not
  // take the whole product down, but it is logged loudly.
  if (error) {
    console.warn("[rate-limit] check failed, allowing request:", error.message);
    return { remaining: limit };
  }

  const result = (data ?? {}) as { allowed?: boolean; remaining?: number; retry_after_seconds?: number };
  if (result.allowed === false) {
    throw new RateLimitError(result.retry_after_seconds ?? windowSeconds, limit, windowSeconds);
  }
  return { remaining: result.remaining ?? 0 };
}
