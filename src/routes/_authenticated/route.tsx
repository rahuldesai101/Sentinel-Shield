import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LayoutDashboard, ScanSearch, History, Settings, LogOut, Shield, Menu, Moon, Sun, X, Sparkles, QrCode, Globe, FileWarning, KeyRound, Cloud } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { NotificationBell } from "@/components/notification-bell";
import { readGroqSettings } from "@/lib/ai-config";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthedLayout,
});

const NAV = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/scan", icon: ScanSearch, label: "New Scan" },
  { to: "/chat", icon: Sparkles, label: "S.E.N.T.I.N.A.L" },
  { to: "/qr-shield", icon: QrCode, label: "QR Shield" },
  { to: "/url-scan", icon: Globe, label: "URL Reputation" },
  { to: "/file-scan", icon: FileWarning, label: "Attachment Scan" },
  { to: "/history", icon: History, label: "History" },
  { to: "/api-keys", icon: KeyRound, label: "AI Provider" },
  { to: "/settings", icon: Settings, label: "Settings" },
] as const;

function AuthedLayout() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<"lovable" | "groq">("lovable");

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    const sync = () => {
      const s = readGroqSettings();
      setProvider(s.enabled && s.apiKey ? "groq" : "lovable");
    };
    sync();
    window.addEventListener("sentinel:ai-config-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sentinel:ai-config-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => { setOpen(false); }, [pathname]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("theme", next ? "dark" : "light"); } catch {}
  };

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  };

  const initial = (user.user_metadata?.full_name || user.email || "?").charAt(0).toUpperCase();

  return (
    <div className="min-h-screen aurora-bg text-foreground flex">
      {/* Sidebar */}
      <aside className={`fixed md:sticky md:top-0 z-40 h-screen w-64 glass-strong flex flex-col transition-transform ${open ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}>
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <Link to="/dashboard" className="flex items-center gap-2 font-semibold">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-chart-5 text-primary-foreground grid place-items-center shadow-lg shadow-primary/30"><Shield className="h-4 w-4" /></div>
            <span className="bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text">Sentinel</span>
          </Link>
          <button onClick={() => setOpen(false)} className="md:hidden p-1"><X className="h-5 w-5" /></button>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-white/5 transition group"
              activeProps={{ className: "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm bg-gradient-to-r from-primary/20 to-primary/5 text-primary font-medium border border-primary/20 shadow-sm shadow-primary/10" }}>
              <n.icon className="h-4 w-4 shrink-0" /> {n.label}
            </Link>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-1">
          <button onClick={toggleTheme} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm hover:bg-white/5">
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {dark ? "Light" : "Dark"} mode
          </button>
          <button onClick={signOut} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm hover:bg-destructive/10 text-destructive">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
          <div className="flex items-center gap-2 px-2 pt-3 mt-1 border-t border-white/10">
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-primary to-chart-5 text-primary-foreground grid place-items-center text-sm font-semibold shadow-lg shadow-primary/30">{initial}</div>
            <div className="text-xs min-w-0">
              <div className="font-medium truncate">{user.user_metadata?.full_name || user.email}</div>
              <div className="text-muted-foreground truncate">{user.email}</div>
            </div>
          </div>
        </div>
      </aside>

      {open && <div onClick={() => setOpen(false)} className="md:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-30" />}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 glass border-b border-white/10 flex items-center px-4 md:px-8 gap-3">
          <button onClick={() => setOpen(true)} className="md:hidden"><Menu className="h-5 w-5" /></button>
          <Link to="/dashboard" className="flex items-center gap-2 font-semibold md:hidden">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-primary to-chart-5 text-primary-foreground grid place-items-center"><Shield className="h-3.5 w-3.5" /></div>
            Sentinel
          </Link>
          <div className="flex-1" />
          <Link
            to="/api-keys"
            title={provider === "groq" ? "Using Groq (click to change)" : "Using Lovable AI (click to switch to Groq)"}
            className={`hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition ${provider === "groq" ? "bg-chart-5/15 border-chart-5/40 text-chart-5" : "bg-primary/10 border-primary/30 text-primary"}`}
          >
            {provider === "groq" ? <Sparkles className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
            {provider === "groq" ? "Groq" : "Lovable AI"}
          </Link>
          <NotificationBell />
        </header>
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
