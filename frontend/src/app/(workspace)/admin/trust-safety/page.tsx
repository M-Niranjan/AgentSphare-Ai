"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface TrustSafetyPayload {
  moderation_records: {
    id: string;
    entity_type: string;
    entity_id: string;
    severity: string;
    flags: string[];
    reason: string;
    action_taken: string;
    created_at: string;
  }[];
  audit_logs: {
    id: string;
    actor_user_id?: string | null;
    actor_agent_id?: string | null;
    action: string;
    resource_type: string;
    resource_id: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }[];
}

export default function AdminTrustSafetyPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["trust-safety"],
    queryFn: () => apiFetch<TrustSafetyPayload>("/trust-safety/overview"),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Trust, Safety &amp; Governance</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Prompt-injection screening, ungrounded offer claim blocks, moderation history, and immutable audit logs.
        </p>
      </div>

      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          Content Moderation &amp; Guardrail Events
        </div>
        {isLoading ? (
          <div className="h-24 animate-pulse rounded bg-[var(--bg-elevated)]" />
        ) : !data?.moderation_records.length ? (
          <p className="text-xs text-[var(--text-muted)]">No moderation flags or blocks recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <tr>
                  <th className="p-2.5">Entity</th>
                  <th className="p-2.5">Severity</th>
                  <th className="p-2.5">Flags</th>
                  <th className="p-2.5">Action</th>
                  <th className="p-2.5">Reason</th>
                  <th className="p-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.moderation_records.map((m) => (
                  <tr key={m.id}>
                    <td className="p-2.5 capitalize">{m.entity_type}</td>
                    <td className="p-2.5 capitalize">{m.severity}</td>
                    <td className="p-2.5 font-mono text-amber-400">{m.flags.join(", ") || "manual"}</td>
                    <td className="p-2.5 capitalize font-medium">{m.action_taken}</td>
                    <td className="p-2.5 text-[var(--text-secondary)]">{m.reason}</td>
                    <td className="p-2.5 text-[var(--text-muted)]">{new Date(m.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Platform Audit Trail
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-2.5">Action</th>
                <th className="p-2.5">Resource</th>
                <th className="p-2.5">Metadata</th>
                <th className="p-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(data?.audit_logs || []).map((log) => (
                <tr key={log.id}>
                  <td className="p-2.5 font-mono font-medium">{log.action}</td>
                  <td className="p-2.5">{log.resource_type} ({log.resource_id.slice(0, 8)})</td>
                  <td className="p-2.5 font-mono text-[11px] text-[var(--text-secondary)] max-w-md truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                  <td className="p-2.5 text-[var(--text-muted)]">{new Date(log.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
