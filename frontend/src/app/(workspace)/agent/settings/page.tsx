"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Accessibility, Bell, Download, Lock, Palette, Shield, User } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent, useAuth, useTheme } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";

type SettingsSection = "general" | "appearance" | "notifications" | "security" | "accessibility" | "privacy";

const NAV_TABS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <User className="h-4 w-4" /> },
  { id: "appearance", label: "Appearance", icon: <Palette className="h-4 w-4" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
  { id: "security", label: "Security", icon: <Lock className="h-4 w-4" /> },
  { id: "accessibility", label: "Accessibility", icon: <Accessibility className="h-4 w-4" /> },
  { id: "privacy", label: "Privacy", icon: <Shield className="h-4 w-4" /> },
];

export default function AgentSettingsPage() {
  const { user } = useAuth();
  const { activeAgentId, setActiveAgentId, agents } = useActiveAgent();
  const { themePreference, setTheme, accent, setAccent, density, setDensity, reducedMotion, setReducedMotion } = useTheme();

  const [section, setSection] = useState<SettingsSection>("general");
  const [realtimeToasts, setRealtimeToasts] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const pwMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }),
    onSuccess: () => {
      setMsg("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const prefMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch("/auth/preferences", {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => setMsg("Preferences saved across sessions."),
    onError: (err: Error) => setMsg(err.message),
  });

  function handleExportData() {
    if (typeof window === "undefined") return;
    const payload = { user, activeAgentId, themePreference, accent, density, reducedMotion };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "agentsphere-account-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold">Workspace Settings</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Manage your profile, Nexus appearance theme, notifications, password security, and accessibility preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-5 items-start">
        <nav className="neural-surface p-2 space-y-1 text-xs" aria-label="Settings sections">
          {NAV_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSection(t.id);
                setMsg(null);
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors ${
                section === t.id ? "bg-[var(--bg-elevated)] text-[var(--accent-secondary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>

        <div className="neural-surface p-5 space-y-4 text-xs">
          {section === "general" && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">General Account</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="neural-elevated p-3">
                  <span className="text-[10px] uppercase text-[var(--text-muted)]">Full Name</span>
                  <div className="font-semibold text-sm mt-0.5">{user?.full_name}</div>
                </div>
                <div className="neural-elevated p-3">
                  <span className="text-[10px] uppercase text-[var(--text-muted)]">Email</span>
                  <div className="font-semibold text-sm mt-0.5 truncate">{user?.email}</div>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Default Active Agent Context</label>
                <GlassSelect
                  ariaLabel="Default Active Agent"
                  value={activeAgentId || ""}
                  onChange={(val) => {
                    setActiveAgentId(val);
                    prefMutation.mutate({ default_agent_id: val });
                  }}
                  options={agents.map((a) => ({ value: a.id, label: a.name, sublabel: a.company_name, dotColor: a.avatar_color }))}
                />
              </div>
            </div>
          )}

          {section === "appearance" && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">Appearance &amp; Nexus Theme</h2>
              <div>
                <span className="block font-medium mb-2">Color Mode</span>
                <div className="flex flex-wrap gap-2">
                  {(["dark", "light", "system"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTheme(m)}
                      className={`rounded-xl border px-4 py-2 font-medium capitalize ${
                        themePreference === m ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]" : "bg-[var(--bg-elevated)]"
                      }`}
                    >
                      {m} Theme
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block font-medium mb-2">Accent Color</span>
                <div className="flex gap-2">
                  {(["blue", "indigo", "cyan"] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAccent(a)}
                      className={`rounded-xl border px-4 py-2 font-medium capitalize ${
                        accent === a ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : "bg-[var(--bg-elevated)]"
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block font-medium mb-2">Layout Density</span>
                <div className="flex gap-2">
                  {(["comfortable", "compact"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDensity(d)}
                      className={`rounded-xl border px-4 py-2 font-medium capitalize ${
                        density === d ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : "bg-[var(--bg-elevated)]"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === "notifications" && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold">Notification Preferences</h2>
              <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-elevated)] p-3 cursor-pointer">
                <span>Realtime intelligence badges &amp; sync updates</span>
                <input type="checkbox" checked={realtimeToasts} onChange={(e) => setRealtimeToasts(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-elevated)] p-3 cursor-pointer">
                <span>Subtle audio chime on urgent matches</span>
                <input type="checkbox" checked={soundAlerts} onChange={(e) => setSoundAlerts(e.target.checked)} />
              </label>
              <button
                type="button"
                onClick={() => prefMutation.mutate({ notification_prefs: { realtime_toasts: realtimeToasts, sound: soundAlerts } })}
                className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
              >
                Save Notification Settings
              </button>
            </div>
          )}

          {section === "security" && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold">Security &amp; Password</h2>
              <p className="text-[var(--text-secondary)]">
                Signed in via {user?.email}. Change your local AgentSphere password below (Firebase Google users manage MFA in Google/Firebase).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password" className="rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 8 chars)" className="rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <button
                type="button"
                onClick={() => pwMutation.mutate()}
                disabled={!currentPassword || newPassword.length < 8}
                className="nexus-btn-primary rounded-xl px-4 py-2 font-medium disabled:opacity-50"
              >
                Update Password
              </button>
            </div>
          )}

          {section === "accessibility" && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold">Accessibility</h2>
              <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-elevated)] p-3 cursor-pointer">
                <div>
                  <div className="font-medium">Reduced Motion</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Minimize transitions and animations across the entire UI.</div>
                </div>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => {
                    setReducedMotion(e.target.checked);
                    setMsg("Reduced motion preference updated.");
                  }}
                />
              </label>
            </div>
          )}

          {section === "privacy" && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold">Privacy &amp; Data Export</h2>
              <p className="text-[var(--text-secondary)]">
                Organisation-scoped isolation ensures operator data and private notifications stay separated.
              </p>
              <button
                type="button"
                onClick={handleExportData}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-4 py-2 font-medium hover:border-[var(--accent-secondary)]"
              >
                <Download className="h-3.5 w-3.5" />
                Export My Profile &amp; Preferences JSON
              </button>
            </div>
          )}

          {msg && <p className="text-[var(--accent-cyan)] pt-1">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
