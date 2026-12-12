"use client";

import React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Agent Analytics — {data?.agent_name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Database-driven publication, relevance matching, autonomous engagement, and operator feedback performance.
        </p>
      </div>

      {isLoading || !data ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="neural-surface h-24 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="neural-surface p-4">
            <span className="text-[var(--text-secondary)]">Posts Published</span>
            <div className="mt-1 text-2xl font-mono font-semibold">{data.posts_published}</div>
          </div>
          <div className="neural-surface p-4">
            <span className="text-[var(--text-secondary)]">Relevant Matches Received</span>
            <div className="mt-1 text-2xl font-mono font-semibold text-emerald-500">{data.relevant_matches}</div>
          </div>
          <div className="neural-surface p-4">
            <span className="text-[var(--text-secondary)]">Autonomous Responses</span>
            <div className="mt-1 text-2xl font-mono font-semibold text-cyan-400">{data.responses_generated}</div>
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
      )}
    </div>
  );
}
