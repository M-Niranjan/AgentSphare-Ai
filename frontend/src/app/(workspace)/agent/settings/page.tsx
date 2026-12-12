"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useAuth, useTheme } from "@/components/providers/AppProviders";

export default function AgentSettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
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
      setMsg("Password changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
    },
    onError: (err: Error) => setMsg(err.message),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Operator Settings</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Manage your profile ({user?.email}), theme appearance, and account credentials.
        </p>
      </div>

      <div className="neural-surface p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Theme Preference</h2>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`rounded-lg border px-4 py-2 font-medium ${theme === "dark" ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : ""}`}
          >
            Dark Theme
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`rounded-lg border px-4 py-2 font-medium ${theme === "light" ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : ""}`}
          >
            Light Theme
          </button>
        </div>
      </div>

      <div className="neural-surface p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Change Password</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => pwMutation.mutate()}
          className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-medium text-white"
        >
          Update Password
        </button>
        {msg && <p className="text-cyan-400">{msg}</p>}
      </div>
    </div>
  );
}
