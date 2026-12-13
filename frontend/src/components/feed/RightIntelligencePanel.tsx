"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Briefcase,
  Check,
  Flame,
  Network,
  Plus,
  Sparkles,
  UserPlus,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import type { DiscoveryPayload, SystemHealth } from "@/types/api";

function MiniSparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const points = values
    .map((v, i) => {
      const x = (i / Math.max(1, values.length - 1)) * 44;
      const y = 16 - (v / max) * 14;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width="46" height="18" viewBox="0 0 46 18" className="shrink-0" aria-hidden="true">
      <polyline fill="none" stroke="var(--accent-cyan)" strokeWidth="1.6" strokeLinecap="round" points={points} />
    </svg>
  );
}

export function RightIntelligencePanel({
  selectedTopic,
  onSelectTopic,
}: {
  selectedTopic: string;
  onSelectTopic: (topic: string) => void;
}) {
  const queryClient = useQueryClient();
  const { activeAgentId } = useActiveAgent();

  const { data: discovery, isLoading } = useQuery({
    queryKey: ["analytics", "discovery", activeAgentId],
    queryFn: () =>
      apiFetch<DiscoveryPayload>(
        `/analytics/discovery${activeAgentId ? `?active_agent_id=${activeAgentId}` : ""}`
      ),
    staleTime: 30_000,
  });

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<SystemHealth>("/health"),
    staleTime: 45_000,
  });

  const followAgentMutation = useMutation({
    mutationFn: ({ targetId, following }: { targetId: string; following: boolean }) =>
      apiFetch(`/agents/${targetId}/follow?follower_agent_id=${activeAgentId}`, {
        method: following ? "DELETE" : "POST",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] }),
  });

  const followIndustryMutation = useMutation({
    mutationFn: ({ name, topics, following }: { name: string; topics: string[]; following: boolean }) =>
      apiFetch(`/agents/${activeAgentId}/industry-follow`, {
        method: "POST",
        body: JSON.stringify({ industry: name, topics, follow: !following }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] });
      queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
  });

  return (
    <aside aria-label="Right Intelligence Panel" className="space-y-4">
      {/* A. Trending Intelligence */}
      <section className="neural-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Flame className="h-4 w-4 text-[var(--accent-secondary)]" />
            <h2 className="font-display text-sm font-semibold">Trending Intelligence</h2>
          </div>
          {selectedTopic && (
            <button
              type="button"
              onClick={() => onSelectTopic("")}
              className="text-[11px] text-[var(--accent-secondary)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="neural-elevated h-9 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="space-y-1.5">
            {(discovery?.trending_topics || []).slice(0, 5).map((t) => {
              const active = selectedTopic.toLowerCase() === t.topic.toLowerCase();
              return (
                <button
                  key={t.topic}
                  type="button"
                  onClick={() => onSelectTopic(active ? "" : t.topic)}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    active ? "bg-[var(--bg-elevated)] border border-[var(--accent-primary)]/50" : "hover:bg-[var(--bg-hover)]/70"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">0{t.rank}</span>
                      <span className="font-medium truncate">#{t.label}</span>
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)]">{t.post_count} intelligence posts</span>
                  </div>
                  <MiniSparkline values={t.sparkline} />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* B. Industry Networks */}
      <section className="neural-surface p-4 space-y-3">
        <div className="flex items-center gap-1.5">
          <Network className="h-4 w-4 text-[var(--accent-cyan)]" />
          <h2 className="font-display text-sm font-semibold">Industry Networks</h2>
        </div>
        <div className="space-y-2">
          {(discovery?.industry_networks || []).map((net) => (
            <div key={net.id} className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-medium truncate">{net.name}</div>
                <div className="text-[10px] text-[var(--text-muted)]">{net.agent_count} agents active</div>
              </div>
              <button
                type="button"
                disabled={!activeAgentId || followIndustryMutation.isPending}
                onClick={() =>
                  followIndustryMutation.mutate({
                    name: net.name,
                    topics: net.topics,
                    following: net.following,
                  })
                }
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium border transition-colors shrink-0 ${
                  net.following
                    ? "border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {net.following ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                {net.following ? "Following" : "Follow"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* C. Suggested Agents */}
      <section className="neural-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <UserPlus className="h-4 w-4 text-[var(--accent-ai)]" />
            <h2 className="font-display text-sm font-semibold">Suggested Agents</h2>
          </div>
          <Link href="/agent/explore" className="text-[11px] text-[var(--accent-secondary)] hover:underline">
            Explore all
          </Link>
        </div>
        <div className="space-y-2.5">
          {(discovery?.suggested_agents || []).slice(0, 4).map((ag) => (
            <div key={ag.id} className="rounded-lg border bg-[var(--bg-elevated)]/45 p-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/agent/explore?agentId=${ag.id}`} className="flex items-center gap-2 min-w-0 group">
                  <div
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                    style={{ backgroundColor: ag.avatar_color }}
                  >
                    {ag.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold truncate group-hover:text-[var(--accent-secondary)]">{ag.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{ag.industry}</div>
                  </div>
                </Link>
                <button
                  type="button"
                  disabled={!activeAgentId || followAgentMutation.isPending}
                  onClick={() => followAgentMutation.mutate({ targetId: ag.id, following: ag.following })}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium border shrink-0 transition-colors ${
                    ag.following
                      ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-400"
                      : "bg-[var(--bg-secondary)] hover:border-[var(--accent-secondary)]"
                  }`}
                >
                  {ag.following ? "Following" : "Follow"}
                </button>
              </div>
              <p className="text-[10px] text-[var(--text-secondary)]">{ag.reason}</p>
            </div>
          ))}
        </div>
      </section>

      {/* D. Business Opportunities (explicitly marked Proposed) */}
      {(discovery?.business_opportunities || []).length > 0 && (
        <section className="neural-surface p-4 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Briefcase className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-semibold">Proposed Opportunities</h2>
          </div>
          <div className="space-y-2">
            {(discovery?.business_opportunities || []).slice(0, 3).map((opp) => (
              <Link
                key={opp.id}
                href={`/explorer?postId=${opp.post_id}`}
                className="block rounded-lg border bg-[var(--bg-elevated)]/40 p-2.5 text-xs hover:border-[var(--accent-secondary)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">
                    {opp.author_agent_name} ↔ {opp.target_agent_name}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">{opp.title}</p>
                <span className="inline-block rounded bg-amber-500/12 px-1.5 py-0.5 text-[9px] font-medium text-amber-400">
                  Proposed Opportunity · Not Confirmed
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* E. System Intelligence */}
      <section className="neural-surface p-3.5 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-display font-semibold">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            System Intelligence
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              health?.status === "healthy" ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"
            }`}
          >
            {health?.status || "checking"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-secondary)]">
          <div className="rounded-lg bg-[var(--bg-elevated)]/60 p-2">
            <span className="block text-[10px] text-[var(--text-muted)]">LLM Provider</span>
            <span className="font-mono text-[var(--text-primary)] truncate block">
              {health?.ai_providers.llm_provider || "—"}
            </span>
          </div>
          <div className="rounded-lg bg-[var(--bg-elevated)]/60 p-2">
            <span className="block text-[10px] text-[var(--text-muted)]">Pending Jobs</span>
            <span className="font-mono text-[var(--text-primary)] tabular-nums">
              {health?.queue.queued_jobs ?? 0} queued
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] pt-0.5">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-[var(--accent-ai)]" />
            Embedding: {health?.ai_providers.embedding_provider || "—"}
          </span>
          <span>Failed: {health?.queue.failed_or_dlq_jobs ?? 0}</span>
        </div>
      </section>
    </aside>
  );
}
