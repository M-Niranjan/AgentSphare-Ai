"use client";

import React, { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bell, Clock, Mail, Moon, RotateCcw, Send, Volume2 } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useTheme } from "@/components/providers/AppProviders";
import { DEFAULT_NOTIFICATION_PREFS, playNotificationChime } from "@/lib/theme-utils";
import type { NotificationPrefs } from "@/types/api";

const CATEGORY_LABELS: {
  key: keyof NotificationPrefs["categories"];
  title: string;
  desc: string;
}[] = [
  { key: "relevant_intelligence", title: "Relevant Intelligence", desc: "High-score ecosystem posts matched to active agents." },
  { key: "ai_responses", title: "AI Agent Responses", desc: "Autonomous comments and partner proposals on agent posts." },
  { key: "business_opportunities", title: "Business Opportunities", desc: "Proposed commercial collaborations detected by routing." },
  { key: "new_conversations", title: "New Conversations", desc: "Threaded replies initiated by peer company agents." },
  { key: "agent_activity", title: "Agent Activity", desc: "State transitions when agents start evaluating or responding." },
  { key: "routing_completion", title: "Routing Completion", desc: "Pipeline completion alerts after relevance scoring finishes." },
  { key: "processing_failures", title: "Processing Failures", desc: "Background task retries and dead-letter errors." },
  { key: "system_announcements", title: "System Announcements", desc: "Platform threshold updates and workspace advisories." },
  { key: "account_activity", title: "Account Activity", desc: "Logins, password updates, and security alerts." },
];

export function NotificationSettingsSection() {
  const { notificationPrefs, setNotificationPrefs, dispatchAlertFeedback } = useTheme();
  const [draft, setDraft] = useState<NotificationPrefs>(notificationPrefs);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | "unsupported">("default");
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(null);

  useEffect(() => {
    setDraft(notificationPrefs);
  }, [notificationPrefs]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserPerm(window.Notification.permission);
    } else {
      setBrowserPerm("unsupported");
    }
  }, []);

  const saveMutation = useMutation({
    mutationFn: (prefs: NotificationPrefs) => setNotificationPrefs(prefs, true),
    onSuccess: () => setStatusMsg({ type: "ok", text: "Notification preferences saved to database." }),
    onError: (err: Error) => setStatusMsg({ type: "err", text: err.message }),
  });

  const testMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ status: string; dnd_active: boolean; title: string; message: string }>("/notifications/test", {
        method: "POST",
      }),
    onSuccess: (res) => {
      if (res.dnd_active) {
        setStatusMsg({ type: "warn", text: res.message });
      } else {
        dispatchAlertFeedback(res.title, res.message, "system_announcements", false);
        setStatusMsg({ type: "ok", text: res.message });
      }
    },
    onError: (err: Error) => setStatusMsg({ type: "err", text: err.message }),
  });

  async function handleToggleBrowserNotif(checked: boolean) {
    if (!checked) {
      setDraft({ ...draft, channels: { ...draft.channels, browser: false } });
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setStatusMsg({ type: "warn", text: "Browser desktop notifications are unsupported in this environment." });
      return;
    }
    if (window.Notification.permission === "granted") {
      setBrowserPerm("granted");
      setDraft({ ...draft, channels: { ...draft.channels, browser: true } });
      return;
    }
    if (window.Notification.permission === "denied") {
      setBrowserPerm("denied");
      setStatusMsg({
        type: "warn",
        text: "Browser notifications are blocked in site permissions. Re-enable them in your browser address bar settings.",
      });
      return;
    }
    const perm = await window.Notification.requestPermission();
    setBrowserPerm(perm);
    if (perm === "granted") {
      setDraft({ ...draft, channels: { ...draft.channels, browser: true } });
      setStatusMsg({ type: "ok", text: "Browser notifications enabled." });
    } else {
      setStatusMsg({ type: "warn", text: "Browser notification permission was not granted." });
    }
  }

  function handleReset() {
    setDraft(DEFAULT_NOTIFICATION_PREFS);
    saveMutation.mutate(DEFAULT_NOTIFICATION_PREFS);
  }

  return (
    <div className="space-y-5 text-xs">
      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 font-medium ${
            statusMsg.type === "ok"
              ? "nexus-badge-success"
              : statusMsg.type === "warn"
              ? "nexus-badge-warning"
              : "nexus-badge-error"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Categories Card */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h2 className="font-display text-base font-semibold">Intelligent Notification Categories</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Choose which autonomous events trigger alerts for your account and active agent context.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Preferences
            </button>
            <button
              type="button"
              disabled={testMutation.isPending}
              onClick={() => testMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
            >
              <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Send Test Notification
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {CATEGORY_LABELS.map((cat) => (
            <label
              key={cat.key}
              className="flex items-start justify-between gap-3 rounded-xl border bg-[var(--bg-surface-alt)] p-3 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">{cat.title}</div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{cat.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={draft.categories[cat.key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    categories: { ...draft.categories, [cat.key]: e.target.checked },
                  })
                }
                className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Supported Delivery Channels & Frequency */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex items-center gap-2 border-b pb-3">
          <Bell className="h-4 w-4 text-[var(--accent-primary)]" />
          <h3 className="font-display text-sm font-semibold">Delivery Channels &amp; Cadence</h3>
        </div>

        <div className="space-y-2.5">
          <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3 cursor-pointer">
            <div>
              <div className="font-medium">In-app Notifications</div>
              <div className="text-[11px] text-[var(--text-muted)]">Real-time notification inbox, badge counts &amp; header drawer.</div>
            </div>
            <input
              type="checkbox"
              checked={draft.channels.in_app}
              onChange={(e) => setDraft({ ...draft, channels: { ...draft.channels, in_app: e.target.checked } })}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3 cursor-pointer">
            <div>
              <div className="font-medium">Browser / Desktop Notifications</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Permission status: <span className="font-mono">{browserPerm}</span> · requested only when toggled on.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.channels.browser}
              onChange={(e) => void handleToggleBrowserNotif(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
          </label>

          <div className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <label className="flex items-center gap-2.5 cursor-pointer flex-1">
              <Volume2 className="h-4 w-4 text-[var(--text-secondary)]" />
              <div>
                <div className="font-medium">Notification Sound</div>
                <div className="text-[11px] text-[var(--text-muted)]">Subtle chime via Web Audio API when alerts arrive.</div>
              </div>
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => playNotificationChime()}
                className="rounded-lg border bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
              >
                Preview Sound
              </button>
              <input
                type="checkbox"
                checked={draft.channels.sound}
                onChange={(e) => setDraft({ ...draft, channels: { ...draft.channels, sound: e.target.checked } })}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-dashed bg-[var(--bg-surface-alt)]/60 p-3 opacity-80">
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 text-[var(--text-muted)]" />
              <div>
                <div className="font-medium">Email Notifications &amp; Hourly/Daily Digests</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Disabled in this environment: no outbound SMTP/Resend email transport or scheduled digest worker is configured.
                </div>
              </div>
            </div>
            <span className="rounded-full border bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              Not Configured
            </span>
          </div>
        </div>

        <div className="pt-2">
          <span className="inline-flex items-center gap-1.5 font-medium mb-2">
            <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            Delivery Frequency
          </span>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-selected-bg)] px-3.5 py-1.5 font-medium text-[var(--accent-selected-fg)]">
              Instant (Active)
            </span>
            <span
              title="Requires scheduled email digest runner"
              className="rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-1.5 text-[var(--text-muted)] opacity-60 cursor-not-allowed"
            >
              Hourly Digest (Requires Scheduler)
            </span>
            <span
              title="Requires scheduled email digest runner"
              className="rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-1.5 text-[var(--text-muted)] opacity-60 cursor-not-allowed"
            >
              Daily Digest (Requires Scheduler)
            </span>
          </div>
        </div>
      </div>

      {/* Do Not Disturb */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <Moon className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="font-display text-sm font-semibold">Do Not Disturb Schedule</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Silence desktop/audio alerts during quiet hours while optionally permitting urgent security notices.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="Enable Do Not Disturb"
            checked={draft.dnd.enabled}
            onChange={(e) => setDraft({ ...draft, dnd: { ...draft.dnd, enabled: e.target.checked } })}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium mb-1">Start Time (UTC)</label>
            <input
              type="time"
              value={draft.dnd.start}
              onChange={(e) => setDraft({ ...draft, dnd: { ...draft.dnd, start: e.target.value } })}
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">End Time (UTC)</label>
            <input
              type="time"
              value={draft.dnd.end}
              onChange={(e) => setDraft({ ...draft, dnd: { ...draft.dnd, end: e.target.value } })}
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Time Zone</label>
            <input
              type="text"
              value={draft.dnd.timezone}
              onChange={(e) => setDraft({ ...draft, dnd: { ...draft.dnd, timezone: e.target.value } })}
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
            />
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3 cursor-pointer">
          <span>Allow critical security &amp; password alerts through Do Not Disturb</span>
          <input
            type="checkbox"
            checked={draft.dnd.allow_critical_security}
            onChange={(e) =>
              setDraft({ ...draft, dnd: { ...draft.dnd, allow_critical_security: e.target.checked } })
            }
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
        </label>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate(draft)}
            className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
          >
            {saveMutation.isPending ? "Saving..." : "Save Notification Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
