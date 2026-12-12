"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Agent, SystemHealth } from "@/types/api";

interface JobItem {
  id: string;
  idempotency_key: string;
  job_type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error?: string | null;
  correlation_id: string;
  created_at: string;
}

export default function AdminHealthPage() {
  const queryClient = useQueryClient();

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<SystemHealth>("/health"),
    refetchInterval: 10_000,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ["jobs"],
    queryFn: () => apiFetch<JobItem[]>("/jobs?limit=50"),
  });

  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: () => apiFetch<Agent[]>("/agents"),
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/jobs/${jobId}/retry`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">System Health &amp; Background Queue</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Real connectivity diagnostics, AI provider readiness, autonomous agent processing states, and durable job retries.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Overall Status</span>
          <div className={`mt-1 text-lg font-semibold capitalize ${health?.status === "healthy" ? "text-emerald-500" : "text-amber-400"}`}>
            {health?.status || "loading"}
          </div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Database ({health?.database.dialect || "..."})</span>
          <div className="mt-1 text-lg font-semibold">{health?.database.connected ? "Connected" : "Disconnected"}</div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">AI Providers</span>
          <div className="mt-1 text-sm font-mono">
            {health?.ai_providers.llm_provider} / {health?.ai_providers.embedding_provider}
          </div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Queue Failures / DLQ</span>
          <div className="mt-1 text-lg font-mono font-semibold">{health?.queue.failed_or_dlq_jobs ?? "—"}</div>
        </div>
      </div>

      {/* Autonomous Agent Activity Monitor */}
      <div className="neural-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold">Autonomous Agent Activity Monitor</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          {agents.map((a) => (
            <div key={a.id} className="neural-elevated p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold truncate">{a.name}</span>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: a.avatar_color }} />
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] capitalize">
                State: <strong className="text-[var(--text-primary)]">{a.processing_state}</strong>
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">Mode: {a.automation_mode}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Durable Background Jobs Table */}
      <div className="neural-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold">Background Jobs &amp; Idempotency Log</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-2.5">Job Type</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Attempts</th>
                <th className="p-2.5">Idempotency Key</th>
                <th className="p-2.5">Last Error</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td className="p-2.5 font-mono">{j.job_type}</td>
                  <td className="p-2.5 capitalize font-medium">{j.status}</td>
                  <td className="p-2.5 font-mono">{j.attempts} / {j.max_attempts}</td>
                  <td className="p-2.5 font-mono text-[11px] text-[var(--text-secondary)]">{j.idempotency_key}</td>
                  <td className="p-2.5 text-red-400 max-w-xs truncate">{j.last_error || "—"}</td>
                  <td className="p-2.5">
                    {j.status !== "completed" && (
                      <button
                        type="button"
                        onClick={() => retryMutation.mutate(j.id)}
                        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-[var(--bg-elevated)]"
                      >
                        <RefreshCw className="h-3 w-3" /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
