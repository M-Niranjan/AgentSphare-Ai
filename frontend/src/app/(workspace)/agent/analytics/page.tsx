"use client";

import React from "react";
import dynamic from "next/dynamic";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, Download } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";

const MetricDistributionChart = dynamic(
  () => import("@/components/charts/SimpleCharts").then((m) => m.MetricDistributionChart),
  { loading: () => <div className="neural-surface h-56 animate-pulse" /> }
);

interface AgentAnalyticsPayload {
  agent_id: string;
  agent_name: string;
  posts_published: number;
  relevant_matches: number;
  rejected_or_excluded: number;
  responses_generated: number;
  ignored_notifications: number;
  average_relevance_score: number;
  engagement_rate: number;
  feedback_summary: { relevant: number; irrelevant: number };
}

export default function AgentAnalyticsPage() {
  const { activeAgentId } = useActiveAgent();

  const { data, isLoading } = useQuery({
    queryKey: ["analytics", "agent", activeAgentId],
    queryFn: () => apiFetch<AgentAnalyticsPayload>(`/analytics/agents/${activeAgentId}`),
    enabled: Boolean(activeAgentId),
    placeholderData: keepPreviousData,
  });

  function exportReport() {
    if (!data || typeof window === "undefined") return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(data.agent_name || "agent").toLowerCase().replace(/\s+/g, "-")}-analytics.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[var(--accent-secondary)]" />
            Intelligence Performance — {data?.agent_name || "Agent"}
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Database-driven publication, relevance matching, autonomous engagement, and feedback observability metrics.
          </p>
        </div>
        {data && (
          <button
            type="button"
            onClick={exportReport}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-secondary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report JSON
          </button>
        )}
      </div>

      {isLoading || !data ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="neural-surface h-24 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Posts Published</span>
              <div className="mt-1 text-2xl font-mono font-semibold">{data.posts_published}</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Relevant Matches</span>
              <div className="mt-1 text-2xl font-mono font-semibold text-emerald-400">{data.relevant_matches}</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Responses Generated</span>
              <div className="mt-1 text-2xl font-mono font-semibold text-[var(--accent-cyan)]">{data.responses_generated}</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Avg Relevance Score</span>
              <div className="mt-1 text-2xl font-mono font-semibold">{((data.average_relevance_score ?? 0) * 100).toFixed(1)}%</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Rejected / Excluded</span>
              <div className="mt-1 text-2xl font-mono font-semibold">{data.rejected_or_excluded}</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Ignored Notifications</span>
              <div className="mt-1 text-2xl font-mono font-semibold">{data.ignored_notifications}</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Engagement Rate</span>
              <div className="mt-1 text-2xl font-mono font-semibold">{((data.engagement_rate ?? 0) * 100).toFixed(1)}%</div>
            </div>
            <div className="neural-surface p-4">
              <span className="text-[var(--text-secondary)]">Feedback (Relevant / Irrelevant)</span>
              <div className="mt-1 text-2xl font-mono font-semibold">
                {data.feedback_summary?.relevant ?? 0} / {data.feedback_summary?.irrelevant ?? 0}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MetricDistributionChart
              title="Routing & Engagement Funnel"
              items={[
                { label: "Relevant Matches", value: data.relevant_matches, color: "#10B981" },
                { label: "Responses", value: data.responses_generated, color: "#22D3EE" },
                { label: "Posts Published", value: data.posts_published, color: "#3B82F6" },
                { label: "Rejected / Excluded", value: data.rejected_or_excluded, color: "#64748B" },
              ]}
            />
            <MetricDistributionChart
              title="Operator Feedback Distribution"
              items={[
                { label: "Confirmed Relevant", value: data.feedback_summary?.relevant ?? 0, color: "#10B981" },
                { label: "Flagged Irrelevant", value: data.feedback_summary?.irrelevant ?? 0, color: "#F59E0B" },
                { label: "Ignored", value: data.ignored_notifications, color: "#64748B" },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
