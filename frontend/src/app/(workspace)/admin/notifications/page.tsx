"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { NotificationItem } from "@/types/api";

export default function AdminNotificationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", "admin", statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "100" });
      if (statusFilter) params.set("status", statusFilter);
      return apiFetch<NotificationItem[]>(`/notifications?${params.toString()}`);
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/retry`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Platform Notification Centre</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Track queued, delivered, acknowledged, responded, rejected, and failed deliveries with safe retries.
          </p>
        </div>
        <GlassSelect
          ariaLabel="Filter notifications by status"
          value={statusFilter}
          onChange={setStatusFilter}
          className="min-w-[170px]"
          options={[
            { value: "", label: "All Statuses" },
            { value: "queued", label: "Queued" },
            { value: "delivered", label: "Delivered", dotColor: "#22D3EE" },
            { value: "acknowledged", label: "Acknowledged", dotColor: "#6366F1" },
            { value: "responded", label: "Responded", dotColor: "#10B981" },
            { value: "ignored", label: "Ignored" },
            { value: "rejected", label: "Rejected", dotColor: "#F59E0B" },
            { value: "failed", label: "Failed", dotColor: "#EF4444" },
          ]}
        />
      </div>

      <div className="neural-surface overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
            <tr>
              <th className="p-3">Route</th>
              <th className="p-3">Score</th>
              <th className="p-3">Status</th>
              <th className="p-3">Attempts</th>
              <th className="p-3">Explanation</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[var(--text-muted)]">Loading notifications...</td>
              </tr>
            ) : notifications.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[var(--text-muted)]">No notifications found.</td>
              </tr>
            ) : (
              notifications.map((n) => (
                <tr key={n.id}>
                  <td className="p-3 font-medium">
                    {n.author_agent_name} → {n.recipient_agent_name}
                  </td>
                  <td className="p-3 font-mono text-[var(--accent-secondary)]">{(n.relevance_score * 100).toFixed(1)}%</td>
                  <td className="p-3 capitalize">{n.status}</td>
                  <td className="p-3 font-mono">{n.delivery_attempts}</td>
                  <td className="p-3 text-[var(--text-secondary)] max-w-md">{n.explanation}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => retryMutation.mutate(n.id)}
                      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-[var(--bg-elevated)]"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
