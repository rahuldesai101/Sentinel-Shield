import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type ScanStatus = "idle" | "pending" | "complete" | "failed";

/**
 * Listens on Supabase realtime for a pending scan row to settle. Used as the
 * completion channel for the asynchronous scan pipeline — the UI shows a
 * pending record immediately and this reports the verdict when it lands.
 * Falls back to polling if the realtime channel never connects.
 */
export function useScanRealtime(scanId: string | null, onSettled?: (row: any) => void) {
  const [row, setRow] = useState<any | null>(null);
  const settled = useRef(false);
  const cb = useRef(onSettled);
  cb.current = onSettled;

  useEffect(() => {
    if (!scanId) {
      setRow(null);
      return;
    }
    settled.current = false;
    let cancelled = false;

    const handle = (r: any) => {
      if (cancelled || settled.current || !r) return;
      setRow(r);
      if (r.status === "complete" || r.status === "failed") {
        settled.current = true;
        cb.current?.(r);
      }
    };

    const channel = supabase
      .channel(`scan:${scanId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "scan_history", filter: `id=eq.${scanId}` },
        (payload) => handle(payload.new),
      )
      .subscribe();

    // Polling safety net in case the socket is blocked (proxies, offline tabs).
    const poll = setInterval(async () => {
      if (settled.current) return;
      const { data } = await supabase.from("scan_history").select("*").eq("id", scanId).maybeSingle();
      handle(data);
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [scanId]);

  return row;
}
