// Bearer-token authentication for raw HTTP server routes.
//
// `requireSupabaseAuth` is server-*function* middleware and cannot be attached
// to a TSS file route, so streaming endpoints such as /api/chat use this
// equivalent check: same publishable-key client, same token validation, same
// RLS scoping as the signed-in user.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

function isOpaqueKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

export interface AuthedRequest {
  supabase: SupabaseClient<Database>;
  userId: string;
}

export async function authenticateRequest(request: Request): Promise<AuthedRequest> {
  const SUPABASE_URL = process.env["SUPABASE_URL"];
  const SUPABASE_PUBLISHABLE_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase environment is not configured");
  }

  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) throw new UnauthorizedError();

  const token = authHeader.slice(7).trim();
  if (!token || token.split(".").length !== 3) throw new UnauthorizedError();

  const key = SUPABASE_PUBLISHABLE_KEY;
  const supabase = createClient<Database>(SUPABASE_URL, key, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (isOpaqueKey(key) && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new UnauthorizedError();

  return { supabase, userId: data.claims.sub as string };
}
