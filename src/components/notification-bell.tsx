import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertOctagon, AlertTriangle, Bell, BellRing, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useAlerts, useNotificationPermission } from "@/hooks/use-alerts";

const RISK_TONE: Record<string, { badge: string; rail: string; icon: typeof AlertOctagon }> = {
  CRITICAL: {
    badge: "border-[color-mix(in_oklab,var(--destructive)_65%,transparent)] bg-[color-mix(in_oklab,var(--destructive)_18%,transparent)] text-[var(--destructive)] shadow-[0_0_16px_-4px_color-mix(in_oklab,var(--destructive)_70%,transparent)]",
    rail: "border-l-[var(--destructive)]",
    icon: AlertOctagon,
  },
  HIGH: {
    badge: "border-[color-mix(in_oklab,var(--warning)_65%,transparent)] bg-[color-mix(in_oklab,var(--warning)_16%,transparent)] text-[var(--warning)]",
    rail: "border-l-[var(--warning)]",
    icon: AlertTriangle,
  },
  MEDIUM: {
    badge: "border-[color-mix(in_oklab,var(--warning)_45%,transparent)] bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] text-[var(--warning)]",
    rail: "border-l-[color-mix(in_oklab,var(--warning)_60%,transparent)]",
    icon: AlertTriangle,
  },
  DEFAULT: {
    badge: "border-[color-mix(in_oklab,var(--success)_55%,transparent)] bg-[color-mix(in_oklab,var(--success)_12%,transparent)] text-[var(--success)]",
    rail: "border-l-[var(--success)]",
    icon: ShieldCheck,
  },
};


export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { unread, unreadCount, alerts, markAllRead, markRead } = useAlerts();
  const { permission, request, asked } = useNotificationPermission();

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const items = (unread.length > 0 ? unread : alerts).slice(0, 8);
  const hasUnread = unreadCount > 0;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${hasUnread ? ` (${unreadCount} unread)` : ""}`}
        className={`relative grid h-11 w-11 place-items-center border border-border transition-colors glass-hover lg:h-9 lg:w-9 ${hasUnread ? "mono-invert" : ""}`}
      >
        {hasUnread ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        {hasUnread && (
          <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center border border-border bg-background px-1 font-mono text-[9px] font-bold text-foreground">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-2 top-16 z-50 max-w-[calc(100vw-1rem)] border border-border bg-[rgba(13,15,20,0.95)] backdrop-blur-md shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2.5">
            <div className="min-w-0">
              <div className="panel-label flex items-center gap-2"><ShieldAlert className="h-3.5 w-3.5 text-[var(--destructive)]" /> High-risk alerts</div>
              <div className="meta mt-1 text-muted-foreground">Medium risk and above</div>
            </div>
            {hasUnread && (
              <button onClick={markAllRead} className="shrink-0 font-mono text-[0.6rem] uppercase tracking-[0.14em] underline">Mark all read</button>
            )}
          </div>

          {"Notification" in globalThis && permission === "default" && !asked && (
            <div className="border-b border-border p-3">
              <div className="panel-label">Enable browser alerts</div>
              <p className="meta mt-1.5 text-muted-foreground">Get notified even when Sentinel isn't focused.</p>
              <button onClick={() => void request()} className="btn-mono mt-2.5 w-full">Enable notifications</button>
            </div>
          )}

          <div className="max-h-[60vh] overflow-y-auto sm:max-h-96">
            {items.length === 0 ? (
              <div className="p-10 text-center">
                <Bell className="mx-auto mb-3 h-7 w-7 text-muted-foreground" />
                <span className="meta text-muted-foreground">No high-risk alerts.</span>
              </div>
            ) : (
              <ul>
                {items.map((a) => {
                  const risk = String(a.risk_level).toUpperCase();
                  const tone = RISK_TONE[risk] ?? RISK_TONE.DEFAULT;
                  const Icon = tone.icon;
                  return (
                    <li key={a.id} className={`group grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border p-3 last:border-b-0 border-l-2 ${tone.rail}`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[0.6rem] font-bold uppercase tracking-[0.14em] ${tone.badge}`}>
                            <Icon className="h-3 w-3" /> {risk}
                          </span>
                          <span className="truncate font-mono text-[0.7rem] font-bold uppercase tracking-[0.1em]">{a.category}</span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[0.78rem] leading-relaxed text-foreground/80">{a.input_preview}</p>
                        <div className="mt-1.5">
                          <span className="inline-block border border-border/60 bg-muted/30 px-1.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-muted-foreground">
                            {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => markRead(a.id)}
                        className="no-min-target grid h-7 w-7 shrink-0 place-items-center border border-border glass-hover"
                        aria-label="Dismiss"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>


          <div className="border-t border-border">
            <Link
              to="/history"
              onClick={() => setOpen(false)}
              className="block py-3 text-center font-mono text-[0.65rem] font-bold uppercase tracking-[0.16em] glass-hover"
            >
              View all in history →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

