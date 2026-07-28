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
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">Manage your account and preferences.</p>
      </div>

      <form onSubmit={saveProfile} className="rounded-2xl border bg-card p-6 space-y-4">
        <h2 className="font-semibold">Profile</h2>
        <div>
          <label className="text-xs font-medium">Email</label>
          <input value={user.email ?? ""} disabled className="mt-1 w-full rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground" />
        </div>
        <div>
          <label className="text-xs font-medium">Full name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
        </div>
        <button type="submit" disabled={saving} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 inline-flex items-center gap-2">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save profile
        </button>
      </form>

      <form onSubmit={changePassword} className="rounded-2xl border bg-card p-6 space-y-4">
        <h2 className="font-semibold">Change password</h2>
        <div>
          <label className="text-xs font-medium">New password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
        </div>
        <button type="submit" disabled={changing || !password} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 inline-flex items-center gap-2">
          {changing && <Loader2 className="h-4 w-4 animate-spin" />} Update password
        </button>
      </form>

      <div className="rounded-2xl border bg-card p-6">
        <h2 className="font-semibold">About Sentinel</h2>
        <p className="text-sm text-muted-foreground mt-2">
          Sentinel uses advanced AI to detect over 20 categories of spam, scams, phishing, and fraudulent content.
          Every scan is private to your account.
        </p>
      </div>
    </div>
  );
}
