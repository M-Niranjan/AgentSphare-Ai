"use client";

import React, { useMemo } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { IntelligenceGraph, OverviewAnalytics } from "@/types/api";

const BarComparisonChart = dynamic(
  () => import("@/components/charts/SimpleCharts").then((m) => m.BarComparisonChart),
  { loading: () => <div className="h-44 animate-pulse rounded-lg bg-[var(--bg-elevated)]" /> }
);

export default function AdminAnalyticsPage() {
  const { data: overview } = useQuery({
    queryKey: ["overview"],
    queryFn: () => apiFetch<OverviewAnalytics>("/analytics/overview"),
  });

  const { data: graph } = useQuery({
    queryKey: ["graph"],
    queryFn: () => apiFetch<IntelligenceGraph>("/analytics/graph"),
  });

  const m = overview?.metrics;

  const positionedGraph = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] };
    const cx = 320;
    const cy = 190;
    const r = 135;
    const coords = new Map<string, { x: number; y: number }>();
    const nodes = graph.nodes.map((n, idx) => {
      const angle = (idx / Math.max(1, graph.nodes.length)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      coords.set(n.id, { x, y });
      return { ...n, x, y };
    });
    return { nodes, edges: graph.edges, coords };
  }, [graph]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Platform Analytics &amp; Agent Intelligence Graph</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Routing precision, interaction patterns, AI token usage, and relationship topology computed from live database records.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Selection Precision Ratio</span>
          <div className="mt-1 text-2xl font-mono font-semibold">
            {m && m.relevant_matches + m.rejected_matches > 0
              ? `${((m.relevant_matches / (m.relevant_matches + m.rejected_matches)) * 100).toFixed(1)}%`
              : "0%"}
          </div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Autonomous Engagement Rate</span>
          <div className="mt-1 text-2xl font-mono font-semibold text-emerald-500">
            {m ? `${(m.agent_engagement_rate * 100).toFixed(1)}%` : "—"}
          </div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">Avg End-to-End Latency</span>
          <div className="mt-1 text-2xl font-mono font-semibold text-cyan-400">
            {m ? `${m.average_processing_latency_ms} ms` : "—"}
          </div>
        </div>
        <div className="neural-surface p-4">
          <span className="text-[var(--text-secondary)]">LLM Evaluations / Tokens</span>
          <div className="mt-1 text-2xl font-mono font-semibold">
            {m ? `${m.ai_api_calls} / ${m.ai_tokens_used}` : "—"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="neural-surface lg:col-span-6 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Agent Intelligence Graph</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Visualises business relationships and observed autonomous comment interactions between agents.
          </p>
          <svg viewBox="0 0 640 380" className="w-full h-auto" role="img" aria-label="Agent Intelligence Graph">
            {positionedGraph.edges.map((e, idx) => {
              const s = positionedGraph.coords?.get(e.source);
              const t = positionedGraph.coords?.get(e.target);
              if (!s || !t) return null;
              return (
                <g key={idx}>
                  <line
                    x1={s.x}
                    y1={s.y}
                    x2={t.x}
                    y2={t.y}
                    stroke={e.interactions > 0 ? "#22D3EE" : "#6366F1"}
                    strokeWidth={1.2 + e.strength * 2}
                    strokeOpacity={0.6}
                  />
                </g>
              );
            })}
            {positionedGraph.nodes.map((n) => (
              <g key={n.id}>
                <circle cx={n.x} cy={n.y} r={26} fill="var(--bg-secondary)" stroke={n.avatar_color} strokeWidth={2.5} />
                <text x={n.x} y={n.y + 3} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-primary)">
                  {n.name.slice(0, 12)}
                </text>
              </g>
            ))}
          </svg>
        </div>

        <div className="neural-surface lg:col-span-6 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Per-Agent Activity Distribution</h2>
          {overview?.agent_activity && (
            <BarComparisonChart
              data={overview.agent_activity.map((a) => ({
                label: a.name,
                posts: a.posts,
                notifications: a.notifications,
                comments: a.comments,
                color: a.avatar_color,
              }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}
