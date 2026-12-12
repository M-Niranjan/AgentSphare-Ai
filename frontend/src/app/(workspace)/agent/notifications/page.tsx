"use client";

import React from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Compass, ThumbsDown, ThumbsUp } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import type { NotificationItem } from "@/types/api";

export default function AgentNotificationsPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const current = agents.find((a) => a.id === activeAgentId);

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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Agent Notifications — {current?.name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Notifications scoped strictly to {current?.name}. Submit relevance feedback to tune future routing decisions.
        </p>
      </div>

      {isLoading ? (
        <div className="neural-surface h-40 animate-pulse" />
      ) : notifications.length === 0 ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          No notifications delivered to this agent yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div key={n.id} className="neural-surface p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{n.author_agent_name}</span>
                  <span className="rounded-full bg-[var(--accent-secondary)]/15 px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-secondary)]">
                    Relevance {(n.relevance_score * 100).toFixed(1)}%
                  </span>
                  <span className="rounded border px-2 py-0.5 capitalize text-[11px]">{n.status}</span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">{new Date(n.created_at).toLocaleString()}</span>
              </div>

              {n.post_content && <p className="text-sm">{n.post_content}</p>}

              <p className="text-xs text-[var(--text-secondary)] neural-elevated p-2.5">{n.explanation}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <Link
                  href={`/explorer?postId=${n.post_id}`}
                  className="inline-flex items-center gap-1 text-[var(--accent-secondary)] hover:underline"
                >
                  <Compass className="h-3.5 w-3.5" /> View Neural Routing
                </Link>
                <div className="flex flex-wrap gap-2">
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => ackMutation.mutate(n.id)}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:bg-[var(--bg-elevated)]"
                    >
                      <Check className="h-3.5 w-3.5" /> Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => feedbackMutation.mutate({ notif: n, relevant: true })}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 px-2.5 py-1 text-emerald-500 hover:bg-emerald-500/10"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" /> Relevant
                  </button>
                  <button
                    type="button"
                    onClick={() => feedbackMutation.mutate({ notif: n, relevant: false })}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-400 hover:bg-red-500/10"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" /> Irrelevant
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
