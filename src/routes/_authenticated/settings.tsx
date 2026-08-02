import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Sentinel" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = Route.useRouteContext();
  const [name, setName] = useState<string>(user.user_metadata?.full_name || "");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [changing, setChanging] = useState(false);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ data: { full_name: name } });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Profile updated");
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) return toast.error("Password must be at least 6 characters");
    setChanging(true);
    const { error } = await supabase.auth.updateUser({ password });
    setChanging(false);
    if (error) return toast.error(error.message);
    setPassword("");
    toast.success("Password updated");
  };

  return (
    <div className="min-w-0 max-w-2xl space-y-5">
      <header className="border-b-2 border-border pb-5">
        <div className="panel-label text-muted-foreground">Account</div>
        <h1 className="display-page mt-2">Settings</h1>
        <p className="meta mt-2 text-muted-foreground">Manage your account and preferences.</p>
      </header>

      <form onSubmit={saveProfile} className="panel">
        <div className="border-b-2 border-border px-4 py-2"><h2 className="panel-label">Profile</h2></div>
        <div className="space-y-4 p-4">
          <div className="min-w-0">
            <label htmlFor="email" className="panel-label text-muted-foreground">Email</label>
            <input id="email" value={user.email ?? ""} disabled className="field mt-2 bg-muted/40 text-muted-foreground" />
          </div>
          <div className="min-w-0">
            <label htmlFor="fullname" className="panel-label text-muted-foreground">Full name</label>
            <input id="fullname" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="field mt-2" />
          </div>
          <button type="submit" disabled={saving} className="btn-mono">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save profile
          </button>
        </div>
      </form>

      <form onSubmit={changePassword} className="panel">
        <div className="border-b-2 border-border px-4 py-2"><h2 className="panel-label">Change password</h2></div>
        <div className="space-y-4 p-4">
          <div className="min-w-0">
            <label htmlFor="newpass" className="panel-label text-muted-foreground">New password</label>
            <input id="newpass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} className="field mt-2" />
          </div>
          <button type="submit" disabled={changing || !password} className="btn-mono">
            {changing && <Loader2 className="h-4 w-4 animate-spin" />} Update password
          </button>
        </div>
      </form>

      <section className="panel">
        <div className="border-b-2 border-border px-4 py-2"><h2 className="panel-label">About Sentinel</h2></div>
        <p className="p-4 text-sm leading-relaxed break-words">
          Sentinel uses advanced AI to detect over 20 categories of spam, scams, phishing, and fraudulent content.
          Every scan is private to your account.
        </p>
      </section>
    </div>
  );
}

