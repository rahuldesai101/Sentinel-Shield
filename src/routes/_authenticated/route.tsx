import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  LayoutDashboard, ScanSearch, History, Settings, LogOut, Menu, Moon, Sun, X,
  Sparkles, QrCode, Globe, FileWarning, KeyRound, Cloud, PanelLeftClose, PanelLeftOpen, ChevronUp,
  AudioLines, ShieldHalf,
} from "lucide-react";

import sentinelLogo from "@/assets/sentinel-logo.png.asset.json";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { NotificationBell } from "@/components/notification-bell";
import { useAiProvider } from "@/hooks/use-ai-config";

/**
 * In-memory session cache. `supabase.auth.getSession()` reads the locally
 * persisted session without a network round-trip; a full `getUser()`
 * verification only runs once per app load (or when the session changes),
 * so sub-route clicks never block on the auth server.
 */
let verifiedUser: User | null = null;
let verifiedAt = 0;
const VERIFY_TTL = 5 * 60_000;

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((_event, session) => {
    verifiedUser = session?.user ?? null;
    verifiedAt = session ? Date.now() : 0;
  });
}

async function resolveUser(): Promise<User | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData.session;
  if (!session) {
    verifiedUser = null;
    return null;
  }
  if (verifiedUser && verifiedUser.id === session.user.id && Date.now() - verifiedAt < VERIFY_TTL) {
    return verifiedUser;
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    verifiedUser = null;
    return null;
  }
  verifiedUser = data.user;
  verifiedAt = Date.now();
  return data.user;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const user = await resolveUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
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
  { to: "/voice-scan", icon: AudioLines, label: "Voice Deepfake" },
  { to: "/admin/simulations", icon: ShieldHalf, label: "Phishing Range" },
  { to: "/history", icon: History, label: "History" },
] as const;

const SECONDARY = [
  { to: "/api-keys", icon: KeyRound, label: "AI Provider" },
  { to: "/settings", icon: Settings, label: "Settings" },
] as const;

const SIDEBAR_KEY = "sentinel:sidebar:collapsed";

/** Nav rail — hoisted + memoized so it never re-renders on unrelated state. */
const NavList = memo(function NavList({ mini }: { mini: boolean }) {
  return (
    <nav className="flex-1 overflow-y-auto overflow-x-hidden p-2">
      {NAV.map((n) => {
        const base = `relative flex items-center gap-3 rounded-md px-3 min-h-12 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground transition-colors duration-150 hover:bg-white/5 hover:text-foreground ${mini ? "lg:justify-center lg:px-0" : ""}`;
        return (
          <Link
            key={n.to}
            to={n.to}
            preload="intent"
            title={mini ? n.label : undefined}
            aria-label={n.label}
            className={base}
            activeProps={{ className: `${base} nav-active !text-foreground` }}
          >
            <n.icon className="h-4 w-4 shrink-0" />
            <span className={mini ? "lg:hidden truncate" : "truncate"}>{n.label}</span>
          </Link>
        );
      })}
    </nav>
  );
});

type SidebarProps = {
  mini: boolean;
  ctrlOpen: boolean;
  setCtrlOpen: (fn: (v: boolean) => boolean) => void;
  closeCtrl: () => void;
  closeDrawer: () => void;
  provider: "lovable" | "groq";
  dark: boolean;
  toggleTheme: () => void;
  signOut: () => void;
  toggleCollapsed: () => void;
  collapsed: boolean;
  initial: string;
  displayName: string;
  onMiniAvatarClick: () => void;
};

const SidebarBody = memo(function SidebarBody({
  mini, ctrlOpen, setCtrlOpen, closeCtrl, closeDrawer, provider, dark, toggleTheme,
  signOut, toggleCollapsed, collapsed, initial, displayName, onMiniAvatarClick,
}: SidebarProps) {
  return (
    <>
      <div className={`flex min-h-16 items-center justify-between gap-2 hairline-b px-4 ${mini ? "lg:justify-center lg:px-0" : ""}`}>
        <Link to="/dashboard" preload="intent" className="flex min-w-0 items-center gap-2">
          <img src={sentinelLogo.url} alt="Sentinel logo" width={32} height={32} className="h-8 w-8 shrink-0 object-contain" />
          <span className={`truncate font-mono text-sm font-bold uppercase tracking-[0.2em] ${mini ? "lg:hidden" : ""}`}>Sentinel</span>
        </Link>
        <button onClick={closeDrawer} aria-label="Close navigation" className="lg:hidden p-2">
          <X className="h-5 w-5" />
        </button>
      </div>

      <NavList mini={mini} />

      {/* Control center — account, AI provider, settings, theme, sign out */}
      <div className="hairline-t p-2">
        {ctrlOpen && (
          <div className={`gpu-layer mb-2 overflow-hidden rounded-md border border-[var(--hairline)] bg-[var(--surface-strong)] backdrop-blur-xl ${mini ? "lg:hidden" : ""}`}>
            {SECONDARY.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                preload="intent"
                onClick={closeCtrl}
                className="flex items-center gap-3 px-3 min-h-11 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground transition-colors duration-150 hover:bg-white/5 hover:text-foreground"
              >
                <n.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.label}</span>
                {n.to === "/api-keys" && (
                  <span className={`status-token ml-auto gap-1 ${provider === "groq" ? "status-neon" : ""}`}>
                    {provider === "groq" ? <Sparkles className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
                    {provider === "groq" ? "Groq" : "Lovable"}
                  </span>
                )}
              </Link>
            ))}

            <button
              onClick={toggleTheme}
              className="flex w-full items-center gap-3 px-3 min-h-11 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground transition-colors duration-150 hover:bg-white/5 hover:text-foreground"
            >
              {dark ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
              <span>{dark ? "Light" : "Dark"} mode</span>
            </button>

            <button
              onClick={signOut}
              className="flex w-full items-center gap-3 px-3 min-h-11 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-muted-foreground transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--destructive)_14%,transparent)] hover:text-[var(--destructive)]"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>Sign out</span>
            </button>
          </div>
        )}

        <button
          onClick={() => (mini ? onMiniAvatarClick() : setCtrlOpen((v) => !v))}
          aria-expanded={ctrlOpen}
          title="Control center"
          className={`flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors duration-150 hover:bg-white/5 ${mini ? "lg:justify-center lg:px-0" : ""}`}
        >
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-gradient-to-br from-[var(--neon)] to-[var(--violet)] font-mono text-xs font-bold text-[var(--primary-foreground)]">{initial}</div>
          <div className={`min-w-0 flex-1 ${mini ? "lg:hidden" : ""}`}>
            <div className="truncate font-mono text-[0.7rem] uppercase tracking-wider">{displayName}</div>
            <div className="truncate meta text-muted-foreground">Control center</div>
          </div>
          <ChevronUp className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${ctrlOpen ? "" : "rotate-180"} ${mini ? "lg:hidden" : ""}`} />
        </button>

        {/* Single collapse control — desktop only */}
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="mt-1 hidden w-full items-center justify-center gap-2 rounded-md hairline-t py-3 font-mono text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground transition-colors duration-150 hover:bg-white/5 hover:text-foreground lg:flex"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
        </button>
      </div>
    </>
  );
});

function AuthedLayout() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [ctrlOpen, setCtrlOpen] = useState(false);
  const provider = useAiProvider();

  useEffect(() => {
    setDark(!document.documentElement.classList.contains("light"));
    try { setCollapsed(localStorage.getItem(SIDEBAR_KEY) === "true"); } catch {}
  }, []);

  useEffect(() => { setOpen(false); setCtrlOpen(false); }, [pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(SIDEBAR_KEY, String(next)); } catch {}
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("light", !next);
      document.documentElement.classList.toggle("dark", next);
      try { localStorage.setItem("theme", next ? "dark" : "light"); } catch {}
      return next;
    });
  }, []);

  const signOut = useCallback(async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  }, [navigate, qc]);

  const closeCtrl = useCallback(() => setCtrlOpen(false), []);
  const closeDrawer = useCallback(() => setOpen(false), []);
  const goSettings = useCallback(() => { navigate({ to: "/settings" }); }, [navigate]);

  const displayName = user.user_metadata?.full_name || user.email || "";
  const initial = (displayName || "?").charAt(0).toUpperCase();
  const current = [...NAV, ...SECONDARY].find((n) => pathname.startsWith(n.to));
  const railWidth = collapsed ? "lg:w-16" : "lg:w-60";

  const sidebarProps = {
    ctrlOpen, setCtrlOpen, closeCtrl, closeDrawer, provider, dark, toggleTheme,
    signOut, toggleCollapsed, collapsed, initial, displayName, onMiniAvatarClick: goSettings,
  };

  return (
    <div className="flex h-dvh w-full max-w-full overflow-hidden bg-background text-foreground">
      {/* Desktop rail — floating docked glass panel */}
      <aside
        className={`no-scrollbar gpu-layer hidden h-dvh shrink-0 flex-col overflow-y-auto border-r border-[var(--hairline)] bg-[var(--surface)] backdrop-blur-xl transition-[width] duration-200 ease-out lg:flex ${railWidth}`}
      >
        <SidebarBody mini={collapsed} {...sidebarProps} />
      </aside>

      {/* Mobile / tablet drawer */}
      {open && (
        <>
          <div onClick={closeDrawer} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />
          <aside className="no-scrollbar gpu-layer fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col overflow-y-auto border-r border-[var(--hairline)] bg-[var(--surface-strong)] backdrop-blur-2xl shadow-[var(--shadow-ambient)] lg:hidden">
            <SidebarBody mini={false} {...sidebarProps} />
          </aside>
        </>
      )}

      <div className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <header className="gpu-layer z-30 grid min-h-14 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--hairline)] bg-[var(--surface)] px-3 backdrop-blur-xl sm:px-5">
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen(true)} aria-label="Open navigation" className="grid h-11 w-11 place-items-center rounded-md border border-[var(--hairline)] glass-hover lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
          </div>

          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.2em]">
              <Link to="/dashboard" preload="intent" className="shrink-0 text-muted-foreground hover:text-foreground">Sentinel</Link>
              <span className="shrink-0 text-muted-foreground">/</span>
              <span className="truncate font-bold">{current?.label ?? "Console"}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/api-keys"
              preload="intent"
              title={provider === "groq" ? "Using Groq — click to change" : "Using Lovable AI — click to switch to Groq"}
              className={`status-token hidden gap-1.5 sm:inline-flex ${provider === "groq" ? "status-neon" : ""}`}
            >
              {provider === "groq" ? <Sparkles className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
              {provider === "groq" ? "Groq" : "Lovable AI"}
            </Link>
            <NotificationBell />
          </div>
        </header>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <main className="mx-auto w-full max-w-[1600px] min-w-0 p-4 sm:p-6 lg:p-8 2xl:p-10">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
