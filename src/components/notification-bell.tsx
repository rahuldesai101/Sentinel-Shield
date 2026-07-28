import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, BellRing, ShieldAlert, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useAlerts, useNotificationPermission } from "@/hooks/use-alerts";

const RISK_STYLES: Record<string, string> = {
  medium: "bg-warning/10 text-warning border-warning/30",
  high: "bg-destructive/10 text-destructive border-destructive/30",
  critical: "bg-destructive text-destructive-foreground border-destructive",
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
        className="relative h-9 w-9 grid place-items-center rounded-lg hover:bg-muted transition"
      >
        {hasUnread ? <BellRing className="h-4.5 w-4.5 text-primary" /> : <Bell className="h-4 w-4" />}
        {hasUnread && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold grid place-items-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border bg-popover shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between p-3 border-b bg-card/50">
            <div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-primary" /> High-risk alerts
              </div>
              <div className="text-xs text-muted-foreground">Medium risk and above</div>
            </div>
            {hasUnread && (
              <button onClick={markAllRead} className="text-xs text-primary hover:underline">
                Mark all read
              </button>
            )}
          </div>

          {"Notification" in globalThis && permission === "default" && !asked && (
            <div className="p-3 border-b bg-primary/5 text-xs">
              <div className="font-medium">Enable browser alerts</div>
              <p className="text-muted-foreground mt-0.5">Get notified even when Sentinel isn't focused.</p>
              <button
                onClick={() => void request()}
                className="mt-2 text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:opacity-90"
              >
                Enable notifications
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                No high-risk alerts.
              </div>
            ) : (
              <ul className="divide-y">
                {items.map((a) => {
                  const risk = String(a.risk_level).toLowerCase();
                  const cls = RISK_STYLES[risk] || RISK_STYLES.medium;
                  return (
                    <li key={a.id} className="p-3 hover:bg-muted/50 group">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded border ${cls}`}>
                              {risk}
                            </span>
                            <span className="text-sm font-medium truncate">{a.category}</span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                            {a.input_preview}
                          </p>
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                          </div>
                        </div>
                        <button
                          onClick={() => markRead(a.id)}
                          className="opacity-0 group-hover:opacity-100 transition p-1 rounded hover:bg-muted"
                          aria-label="Dismiss"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="p-2 border-t bg-card/50">
            <Link
              to="/history"
              onClick={() => setOpen(false)}
              className="block text-center text-xs text-primary hover:underline py-1.5"
            >
              View all in history →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
