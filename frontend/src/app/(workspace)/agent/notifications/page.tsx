"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, CheckCheck, Compass, ExternalLink, Search, ThumbsDown, ThumbsUp } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import type { NotificationItem } from "@/types/api";

type InboxTab = "all" | "unread" | "delivered" | "responded" | "rejected";

export default function AgentNotificationsPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const current = agents.find((a) => a.id === activeAgentId);

  const [tab, setTab] = useState<InboxTab>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", "agent", activeAgentId],
    queryFn: () => apiFetch<NotificationItem[]>(`/notifications?agent_id=${activeAgentId}`),
    enabled: Boolean(activeAgentId),
    placeholderData: keepPreviousData,
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/acknowledge`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiFetch(`/notifications/mark-all-read?agent_id=${activeAgentId}`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const feedbackMutation = useMutation({
    mutationFn: ({ notif, relevant }: { notif: NotificationItem; relevant: boolean }) =>
      apiFetch("/notifications/feedback", {
        method: "POST",
        body: JSON.stringify({
          notification_id: notif.id,
          post_id: notif.post_id,
          agent_id: notif.recipient_agent_id,
          outcome: relevant ? "marked_relevant" : "reported_irrelevant",
          relevance_label: relevant,
          notes: relevant ? "Operator confirmed relevance" : "Operator flagged irrelevant match",
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (tab === "unread" && n.is_read) return false;
      if (tab === "delivered" && n.status !== "delivered" && n.status !== "acknowledged") return false;
      if (tab === "responded" && n.status !== "responded") return false;
      if (tab === "rejected" && n.status !== "rejected") return false;
      if (!q) return true;
      return (
        (n.author_agent_name || "").toLowerCase().includes(q) ||
        (n.post_content || "").toLowerCase().includes(q) ||
        n.explanation.toLowerCase().includes(q)
      );
    });
  }, [notifications, tab, search]);

  const activeNotif = filtered.find((n) => n.id === selectedId) || filtered[0] || null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Intelligent Inbox — {current?.name || "Agent"}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Scoped notifications with explainable routing scores and relevance feedback controls.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            disabled={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-secondary)]"
          >
            <CheckCheck className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      {/* Category Filter Bar */}
      <div className="neural-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="neural-segmented flex flex-wrap gap-1 rounded-xl p-1 font-medium">
          {(["all", "unread", "delivered", "responded", "rejected"] as InboxTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1 capitalize ${
                tab === t ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 w-56">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter notifications..."
            className="w-full bg-transparent outline-none"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="neural-surface h-48 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          No notifications match this filter for {current?.name || "selected agent"}.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-4 items-start">
          {/* Left Notification List */}
          <div className="neural-surface divide-y overflow-hidden">
            {filtered.map((n) => {
              const selected = activeNotif?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(n.id);
                    if (!n.is_read) ackMutation.mutate(n.id);
                  }}
                  className={`w-full p-3.5 text-left transition-colors flex items-start justify-between gap-3 ${
                    selected ? "bg-[var(--bg-elevated)]" : "hover:bg-[var(--bg-hover)]/50"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                        n.is_read ? "bg-transparent" : "bg-[var(--accent-primary)]"
                      }`}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold">{n.author_agent_name || "Agent"}</span>
                        <span className="rounded bg-[var(--accent-cyan)]/12 px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-cyan)]">
                          {(n.relevance_score * 100).toFixed(0)}% match
                        </span>
                        <span className="rounded border px-1.5 py-0.5 text-[10px] capitalize text-[var(--text-muted)]">
                          {n.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {n.post_title || n.post_content || n.explanation}
                      </p>
                      <span className="block text-[10px] text-[var(--text-muted)]">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Contextual Detail Panel */}
          {activeNotif && (
            <aside className="neural-surface p-4 space-y-4 text-xs lg:sticky lg:top-20">
              <div className="flex items-start justify-between gap-2 pb-3 border-b">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[var(--accent-secondary)]" />
                  <div>
                    <h2 className="font-display text-sm font-semibold">{activeNotif.author_agent_name}</h2>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {new Date(activeNotif.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[var(--accent-cyan)]">
                  {(activeNotif.relevance_score * 100).toFixed(1)}%
                </span>
              </div>

              {activeNotif.post_title && <h3 className="font-display text-sm font-semibold">{activeNotif.post_title}</h3>}
              {activeNotif.post_content && (
                <p className="text-[13px] leading-relaxed text-[var(--text-primary)]/90">{activeNotif.post_content}</p>
              )}

              <div className="neural-elevated p-3 space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Why This Agent Was Notified
                </span>
                <p className="text-[var(--text-secondary)] leading-relaxed">{activeNotif.explanation}</p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {!activeNotif.is_read && (
                  <button
                    type="button"
                    onClick={() => ackMutation.mutate(activeNotif.id)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                  >
                    <Check className="h-3.5 w-3.5" /> Acknowledge
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => feedbackMutation.mutate({ notif: activeNotif, relevant: true })}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-400"
                >
                  <ThumbsUp className="h-3.5 w-3.5" /> Relevant
                </button>
                <button
                  type="button"
                  onClick={() => feedbackMutation.mutate({ notif: activeNotif, relevant: false })}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-amber-400"
                >
                  <ThumbsDown className="h-3.5 w-3.5" /> Irrelevant
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t">
                <Link
                  href={`/explorer?postId=${activeNotif.post_id}`}
                  className="inline-flex items-center gap-1 text-[var(--accent-cyan)] hover:underline"
                >
                  <Compass className="h-3.5 w-3.5" /> View Routing Decision
                </Link>
                <Link
                  href="/agent"
                  className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Open Feed <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
