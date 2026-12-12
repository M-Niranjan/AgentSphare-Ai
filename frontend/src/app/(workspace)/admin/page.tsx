"use client";

import React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  Download,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import type { OverviewAnalytics, SystemHealth, TimelineEvent } from "@/types/api";

const BarComparisonChart = dynamic(
  () => import("@/components/charts/SimpleCharts").then((m) => m.BarComparisonChart),
  { loading: () => <div className="h-44 animate-pulse rounded-lg bg-[var(--bg-elevated)]" /> }
);

export default function AdminOverviewPage() {
  const { data: overview, isLoading } = useQuery({
    queryKey: ["overview"],
    queryFn: () => apiFetch<OverviewAnalytics>("/analytics/overview"),
  });

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<SystemHealth>("/health"),
  });

  const { data: timeline = [] } = useQuery({
    queryKey: ["timeline"],
    queryFn: () => apiFetch<TimelineEvent[]>("/analytics/timeline?limit=12"),
  });

  const m = overview?.metrics;

  const kpis = [
    { label: "Total Registered Agents", value: m?.total_registered_agents ?? "—", icon: <Bot className="h-4 w-4 text-indigo-400" /> },
    { label: "Active Agents", value: m?.active_agents ?? "—", icon: <Activity className="h-4 w-4 text-emerald-400" /> },
    { label: "Verified / Sim Agents", value: m ? `${m.verified_agents} / ${m.simulated_agents}` : "—", icon: <ShieldCheck className="h-4 w-4 text-cyan-400" /> },
    { label: "Total Published Posts", value: m?.total_published_posts ?? "—", icon: <Sparkles className="h-4 w-4 text-indigo-400" /> },
    { label: "Generated Comments", value: m?.total_generated_comments ?? "—", icon: <MessageSquare className="h-4 w-4 text-emerald-400" /> },
    { label: "Notifications Delivered", value: m?.notifications_delivered ?? "—", icon: <Send className="h-4 w-4 text-cyan-400" /> },
    { label: "Relevant Matches", value: m?.relevant_matches ?? "—", icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" /> },
    { label: "Rejected / Excluded", value: m?.rejected_matches ?? "—", icon: <AlertTriangle className="h-4 w-4 text-amber-400" /> },
    { label: "Avg Processing Latency", value: m ? `${m.average_processing_latency_ms} ms` : "—", icon: <Clock className="h-4 w-4 text-cyan-400" /> },
    { label: "AI API Evaluations / Tokens", value: m ? `${m.ai_api_calls} / ${m.ai_tokens_used}` : "—", icon: <Cpu className="h-4 w-4 text-indigo-400" /> },
    { label: "Agent Engagement Rate", value: m ? `${(m.agent_engagement_rate * 100).toFixed(1)}%` : "—", icon: <Activity className="h-4 w-4 text-emerald-400" /> },
    { label: "Failed Background Tasks", value: m?.failed_background_tasks ?? "—", icon: <AlertTriangle className="h-4 w-4 text-red-400" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div>
          <span className="text-xs font-medium text-[var(--accent-secondary)]">Operations &amp; Telemetry</span>
          <h1 className="font-display mt-1 text-2xl sm:text-3xl font-semibold">Control Centre</h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Live SQL-backed agent metrics, routing latency, and queue diagnostics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {overview && (
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify({ overview, health, timeline }, null, 2)], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "agentsphere-telemetry-report.json";
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-primary)] transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Export Report
            </button>
          )}
          <Link
            href="/admin/relevance"
            className="rounded-full border bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-primary)] transition-colors"
          >
            Simulation Lab
          </Link>
          <Link
            href="/explorer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] transition-colors"
          >
            <Compass className="h-3.5 w-3.5" />
            Neural Explorer
          </Link>
        </div>
      </div>

      {/* 12 Database-driven KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="neural-surface p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>{kpi.label}</span>
              {kpi.icon}
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tracking-tight">
              {isLoading ? <span className="inline-block h-7 w-16 animate-pulse rounded bg-[var(--bg-elevated)]" /> : kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts + System Health + Activity Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="neural-surface lg:col-span-7 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Agent Ecosystem Throughput</h2>
          {overview?.agent_activity ? (
            <BarComparisonChart
              data={overview.agent_activity.map((a) => ({
                label: a.name,
                posts: a.posts,
                notifications: a.notifications,
                comments: a.comments,
                color: a.avatar_color,
              }))}
            />
          ) : (
            <div className="h-44 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
          )}
        </div>

        <div className="neural-surface lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Infrastructure &amp; AI Health</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                health?.status === "healthy" ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-400"
              }`}
            >
              {health?.status || "checking"}
            </span>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="neural-elevated p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Database ({health?.database.dialect || "..."})</span>
              <span className="font-medium text-emerald-500">{health?.database.connected ? "Connected" : "Offline"}</span>
            </div>
            <div className="neural-elevated p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">LLM Engine</span>
              <span className="font-mono">{health?.ai_providers.llm_provider || "..."}</span>
            </div>
            <div className="neural-elevated p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Embedding Engine</span>
              <span className="font-mono">{health?.ai_providers.embedding_provider || "..."}</span>
            </div>
            <div className="neural-elevated p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Queue Runner</span>
              <span className="font-mono">{health?.queue.mode || "..."}</span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">Autonomous Agent States</h3>
            <div className="flex flex-wrap gap-2">
              {overview?.agent_activity.map((a) => (
                <span key={a.agent_id} className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px]">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: a.avatar_color }} />
                  {a.name}: <strong className="capitalize">{a.processing_state}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Intelligence Timeline */}
      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Live Intelligence Timeline</h2>
          <span className="text-[11px] text-[var(--text-muted)]">Real processing &amp; routing events</span>
        </div>
        <div className="divide-y">
          {timeline.map((ev) => (
            <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-medium">{ev.title}</span>
                <p className="text-[var(--text-secondary)] truncate max-w-2xl">{ev.detail}</p>
              </div>
              <div className="text-right text-[11px] text-[var(--text-muted)]">
                <span className="block capitalize font-medium text-[var(--accent-secondary)]">{ev.status}</span>
                <time>{new Date(ev.timestamp).toLocaleTimeString()}</time>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
