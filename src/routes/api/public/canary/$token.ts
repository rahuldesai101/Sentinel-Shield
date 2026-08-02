import { createFileRoute } from "@tanstack/react-router";

// Tracking canary. If a scammer ever opens a staged canary link, we record the
// hit against the honeypot payload that produced it. No PII is collected and no
// data is returned to the caller.
const PIXEL = Uint8Array.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
  0xff, 0xff, 0xff, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

export const Route = createFileRoute("/api/public/canary/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const token = String(params.token ?? "");
        if (/^[a-z0-9]{16,64}$/.test(token)) {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            await supabaseAdmin
              .from("honeypot_payloads")
              .update({ status: "triggered", notes: `Canary opened at ${new Date().toISOString()}` })
              .eq("canary_token", token);
          } catch {
            /* never surface internals to the caller */
          }
        }
        return new Response(PIXEL, {
          headers: { "content-type": "image/gif", "cache-control": "no-store" },
        });
      },
    },
  },
});
