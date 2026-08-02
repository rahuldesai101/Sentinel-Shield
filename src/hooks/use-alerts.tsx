import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listScans } from "@/lib/scans.functions";

const SEEN_KEY = "sentinel:alerts:seen";
const PUSH_ASKED_KEY = "sentinel:alerts:push-asked";
const ALERT_LEVELS = new Set(["medium", "high", "critical"]);

export type ScanRow = Awaited<ReturnType<typeof listScans>>[number];

function loadSeen(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch { return new Set(); }
}

function saveSeen(set: Set<string>) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(set).slice(-200))); } catch {}
}

export function isAlertLevel(risk: string | null | undefined) {
  return !!risk && ALERT_LEVELS.has(String(risk).toLowerCase());
}

/** Strips markdown syntax so native notifications never show raw `**`/`#`/`-` tokens. */
export function stripMarkdown(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fires a browser notification when the tab is not focused; falls back silently.
 */
export function firePushNotification(scan: Pick<ScanRow, "category" | "risk_level" | "input_preview">) {
  if (typeof window === "undefined") return;
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    const level = String(scan.risk_level).toUpperCase();
    const title = `[SENTINEL ALERT] ${level} risk detected`;
    const summary = stripMarkdown(scan.input_preview ?? "");
    const body = [
      `Category: ${stripMarkdown(String(scan.category ?? "Unclassified"))}`,
      summary ? `Content: ${summary.slice(0, 140)}` : "Sentinel detected a suspicious scan.",
    ].join("\n");
    new Notification(title, { body, tag: "sentinel-alert", icon: "/favicon.ico" });
  } catch {}
}


export function useNotificationPermission() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported",
  );

  const request = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported" as const;
    try {
      const p = await Notification.requestPermission();
      setPermission(p);
      try { localStorage.setItem(PUSH_ASKED_KEY, "1"); } catch {}
      return p;
    } catch {
      return "denied" as const;
    }
  }, []);

  const asked = typeof window !== "undefined" && !!localStorage.getItem(PUSH_ASKED_KEY);

  return { permission, request, asked };
}

/**
 * Polls scan history and derives unread high-risk alerts.
 * Fires browser push notifications for newly-seen high-risk scans.
 */
export function useAlerts() {
  const fn = useServerFn(listScans);
  const query = useQuery({
    queryKey: ["scans"],
    queryFn: () => fn(),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const [seen, setSeen] = useState<Set<string>>(() => loadSeen());

  const alerts = useMemo(() => {
    const rows = query.data ?? [];
    return rows.filter((r) => isAlertLevel(r.risk_level));
  }, [query.data]);

  const unread = useMemo(() => alerts.filter((a) => !seen.has(a.id)), [alerts, seen]);

  // Fire browser push notifications for new unseen high-risk scans
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const newest = unread[0];
    if (!newest) return;
    // Don't fire on initial hydration for very old scans (older than 5 min)
    const ageMs = Date.now() - new Date(newest.created_at).getTime();
    if (ageMs > 5 * 60_000) return;
    firePushNotification(newest);
  }, [unread]);

  const markAllRead = useCallback(() => {
    const next = new Set(seen);
    alerts.forEach((a) => next.add(a.id));
    setSeen(next);
    saveSeen(next);
  }, [alerts, seen]);

  const markRead = useCallback((id: string) => {
    setSeen((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveSeen(next);
      return next;
    });
  }, []);

  return {
    alerts,
    unread,
    unreadCount: unread.length,
    markAllRead,
    markRead,
    isLoading: query.isLoading,
  };
}
