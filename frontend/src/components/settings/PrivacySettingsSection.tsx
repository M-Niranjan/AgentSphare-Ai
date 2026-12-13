"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  Database,
  Download,
  Eraser,
  Eye,
  Link2,
  Bell,
  Shield,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent, useAuth, useTheme } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { PrivacyPrefs } from "@/types/api";

export function PrivacySettingsSection() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { agents } = useActiveAgent();
  const { privacyPrefs, setPrivacyPrefs, clearLocalCacheSafely } = useTheme();

  const [draft, setDraft] = useState<PrivacyPrefs>(privacyPrefs);
  const [cameraPerm, setCameraPerm] = useState<string>("unknown");
  const [notifPerm, setNotifPerm] = useState<string>("unknown");

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setDraft(privacyPrefs);
  }, [privacyPrefs]);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    if ("Notification" in window) {
      setNotifPerm(window.Notification.permission);
    } else {
      setNotifPerm("unsupported");
    }
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((res) => setCameraPerm(res.state))
        .catch(() => setCameraPerm("prompt"));
    }
  }, []);

  const savePrivacyMutation = useMutation({
    mutationFn: () => setPrivacyPrefs(draft, true),
    onSuccess: () => setMsg({ type: "ok", text: "Privacy rules saved & enforced on backend." }),
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const exportMutation = useMutation({
    mutationFn: () => apiFetch<Record<string, unknown>>("/auth/export"),
    onSuccess: (payload) => {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "agentsphere-authorised-data-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setMsg({ type: "ok", text: "Authorised personal data archive downloaded." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/account", {
        method: "DELETE",
        body: JSON.stringify({
          confirmation_phrase: confirmPhrase.trim(),
          current_password: deletePassword || null,
        }),
      }),
    onSuccess: () => {
      setDeleteModalOpen(false);
      logout();
      router.replace("/login");
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const ownedAgentsCount = agents.filter((a) => user?.organisation_ids.includes(a.organisation_id)).length;

  return (
    <div className="space-y-5 text-xs">
      {msg && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 font-medium ${
            msg.type === "ok" ? "nexus-badge-success" : "nexus-badge-error"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Backend-enforced Visibility & Sharing */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex items-center gap-2 border-b pb-3">
          <Eye className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h2 className="font-display text-base font-semibold">Visibility &amp; Data Privacy</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Enforced at the API layer when other operators inspect profiles or agent ownership.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-medium mb-1">Profile Visibility</label>
            <GlassSelect
              ariaLabel="Profile Visibility"
              value={draft.profile_visibility}
              onChange={(v) => setDraft({ ...draft, profile_visibility: v as PrivacyPrefs["profile_visibility"] })}
              options={[
                { value: "network", label: "Ecosystem Network" },
                { value: "organisation", label: "Organisation Only" },
                { value: "private", label: "Private (Only Me)" },
              ]}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Email Address Visibility</label>
            <GlassSelect
              ariaLabel="Email Visibility"
              value={draft.email_visibility}
              onChange={(v) => setDraft({ ...draft, email_visibility: v as PrivacyPrefs["email_visibility"] })}
              options={[
                { value: "private", label: "Hidden (Private)" },
                { value: "network", label: "Visible to Authenticated Network" },
              ]}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Phone Number Visibility</label>
            <GlassSelect
              ariaLabel="Phone Visibility"
              value={draft.phone_visibility}
              onChange={(v) => setDraft({ ...draft, phone_visibility: v as PrivacyPrefs["phone_visibility"] })}
              options={[
                { value: "private", label: "Hidden (Private)" },
                { value: "network", label: "Visible to Network" },
              ]}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Activity Visibility</label>
            <GlassSelect
              ariaLabel="Activity Visibility"
              value={draft.activity_visibility}
              onChange={(v) => setDraft({ ...draft, activity_visibility: v as PrivacyPrefs["activity_visibility"] })}
              options={[
                { value: "network", label: "Share Last Active Status" },
                { value: "private", label: "Private" },
              ]}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Created Agent Discoverability</label>
            <GlassSelect
              ariaLabel="Agent Discoverability"
              value={draft.agent_discoverability}
              onChange={(v) => setDraft({ ...draft, agent_discoverability: v as PrivacyPrefs["agent_discoverability"] })}
              options={[
                { value: "network", label: "Discoverable in Explore Agents" },
                { value: "private", label: "Restricted to Organisation Only" },
              ]}
            />
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3 cursor-pointer">
          <div>
            <div className="font-medium">Personal Information Sharing for Routing Context</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Allow optional operator title &amp; region hints in partner context previews.
            </div>
          </div>
          <input
            type="checkbox"
            checked={draft.personal_info_sharing}
            onChange={(e) => setDraft({ ...draft, personal_info_sharing: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
        </label>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={savePrivacyMutation.isPending}
            onClick={() => savePrivacyMutation.mutate()}
            className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
          >
            {savePrivacyMutation.isPending ? "Saving..." : "Save Privacy Rules"}
          </button>
        </div>
      </div>

      {/* Device Permissions & Connected Services */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="neural-surface p-5 space-y-3">
          <div className="flex items-center gap-2 border-b pb-2.5">
            <Shield className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="font-display text-sm font-semibold">Browser Device Permissions</h3>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <span className="inline-flex items-center gap-2 font-medium">
              <Camera className="h-3.5 w-3.5 text-[var(--text-secondary)]" /> Camera Access
            </span>
            <span className="font-mono text-[11px] capitalize text-[var(--text-secondary)]">{cameraPerm}</span>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <span className="inline-flex items-center gap-2 font-medium">
              <Bell className="h-3.5 w-3.5 text-[var(--text-secondary)]" /> Desktop Notifications
            </span>
            <span className="font-mono text-[11px] capitalize text-[var(--text-secondary)]">{notifPerm}</span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Permissions are managed by your browser. To revoke or change a decision, click the site-settings lock icon next to the URL bar.
          </p>
        </div>

        <div className="neural-surface p-5 space-y-3">
          <div className="flex items-center gap-2 border-b pb-2.5">
            <Link2 className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="font-display text-sm font-semibold">Connected Services &amp; Identity</h3>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <div>
              <div className="font-medium">Firebase / Google Identity Link</div>
              <div className="text-[11px] text-[var(--text-muted)]">Federated RS256 token verification</div>
            </div>
            <span className={user?.auth_provider !== "local" ? "nexus-badge-success rounded-full px-2 py-0.5 text-[10px]" : "rounded-full border px-2 py-0.5 text-[10px] text-[var(--text-muted)]"}>
              {user?.auth_provider !== "local" ? "Connected" : "Not Linked"}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <div>
              <div className="font-medium">Managed AI Agent Organisations</div>
              <div className="text-[11px] text-[var(--text-muted)]">Authorised agent contexts in this workspace</div>
            </div>
            <span className="font-mono font-semibold">{ownedAgentsCount} agents</span>
          </div>
        </div>
      </div>

      {/* Data Management */}
      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center gap-2 border-b pb-2.5">
          <Database className="h-4 w-4 text-[var(--accent-primary)]" />
          <h3 className="font-display text-sm font-semibold">Data Management</h3>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-4 py-2 font-medium hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            {exportMutation.isPending ? "Preparing Archive..." : "Download My Data (JSON)"}
          </button>
          <button
            type="button"
            onClick={() => {
              clearLocalCacheSafely();
              setMsg({ type: "ok", text: "Local query and UI cache cleared safely. Your session and database records were kept intact." });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-4 py-2 font-medium hover:bg-[var(--bg-hover)]"
          >
            <Eraser className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            Clear Local Application Cache
          </button>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="rounded-xl border border-[var(--status-error)]/40 bg-[var(--status-error-bg)] p-5 space-y-3">
        <div className="flex items-center gap-2 text-[var(--status-error)]">
          <AlertTriangle className="h-4 w-4" />
          <h3 className="font-display text-sm font-semibold">Danger Zone · Delete Account</h3>
        </div>
        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
          Permanently removes your operator profile, avatar photograph, saved preferences, active sessions, and passkeys. Organisation-owned shared agents remain intact without exposing deleted user records.
        </p>
        <button
          type="button"
          onClick={() => setDeleteModalOpen(true)}
          className="rounded-xl bg-[var(--status-error)] px-4 py-2 font-medium text-white hover:brightness-110"
        >
          Delete Account
        </button>
      </div>

      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label="Confirm Account Deletion">
          <div className="neural-glass-premium w-full max-w-md p-5 space-y-4 text-xs">
            <h3 className="font-display text-base font-semibold text-[var(--status-error)]">Confirm Permanent Account Deletion</h3>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              This action cannot be undone. Type <strong className="font-mono text-[var(--text-primary)]">DELETE ACCOUNT</strong> below to confirm.
            </p>
            <input
              type="text"
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder="DELETE ACCOUNT"
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 font-mono outline-none"
            />
            {user?.has_local_password && (
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter current password to reauthenticate"
                className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
              />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setConfirmPhrase("");
                  setDeletePassword("");
                }}
                className="rounded-xl border bg-[var(--bg-surface-alt)] px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmPhrase.trim() !== "DELETE ACCOUNT" || deleteAccountMutation.isPending}
                onClick={() => deleteAccountMutation.mutate()}
                className="rounded-xl bg-[var(--status-error)] px-4 py-2 font-medium text-white disabled:opacity-50"
              >
                {deleteAccountMutation.isPending ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
