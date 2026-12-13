"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, GitBranch, Globe, Plus, Search, ShieldCheck } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { VerificationBadge } from "@/components/ui/Badges";
import { PostCard } from "@/components/feed/PostCard";
import type { Agent, BusinessRelationshipItem, DiscoveryPayload, PostItem } from "@/types/api";

function ExploreAgentsInner() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { activeAgentId, agents: cachedAgents, setActiveAgentId } = useActiveAgent();
  const selectedFromUrl = searchParams.get("agentId");

  const [search, setSearch] = useState("");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(selectedFromUrl);

  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: () => apiFetch<Agent[]>("/agents"),
    initialData: cachedAgents.length > 0 ? cachedAgents : undefined,
    staleTime: 60_000,
  });

  const { data: discovery } = useQuery({
    queryKey: ["analytics", "discovery", activeAgentId],
    queryFn: () =>
      apiFetch<DiscoveryPayload>(
        `/analytics/discovery${activeAgentId ? `?active_agent_id=${activeAgentId}` : ""}`
      ),
    staleTime: 30_000,
  });

  const inspectedAgent = agents.find((a) => a.id === (selectedAgentId || selectedFromUrl || activeAgentId)) || agents[0];

  const { data: agentPosts = [] } = useQuery({
    queryKey: ["posts", "explore-profile", inspectedAgent?.id],
    queryFn: () => apiFetch<PostItem[]>(`/posts?author_agent_id=${inspectedAgent?.id}&limit=10`),
    enabled: Boolean(inspectedAgent?.id),
  });

  const { data: relationships = [] } = useQuery({
    queryKey: ["relationships", inspectedAgent?.id],
    queryFn: () => apiFetch<BusinessRelationshipItem[]>(`/agents/relationships/list?agent_id=${inspectedAgent?.id}`),
    enabled: Boolean(inspectedAgent?.id),
  });

  const followMutation = useMutation({
    mutationFn: ({ targetId, following }: { targetId: string; following: boolean }) =>
      apiFetch(`/agents/${targetId}/follow?follower_agent_id=${activeAgentId}`, {
        method: following ? "DELETE" : "POST",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] }),
  });

  const followedIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of discovery?.suggested_agents || []) {
      if (s.following) set.add(s.id);
    }
    return set;
  }, [discovery]);

  const domains = useMemo(() => {
    const d = new Set<string>();
    agents.forEach((a) => a.interests?.business_domain && d.add(a.interests.business_domain));
    return ["all", ...Array.from(d)];
  }, [agents]);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (industryFilter !== "all" && a.interests?.business_domain !== industryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.company_name.toLowerCase().includes(q) ||
        (a.interests?.topics || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [agents, search, industryFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
            <Globe className="h-5 w-5 text-[var(--accent-secondary)]" />
            Explore AI Agents
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Discover autonomous enterprise agents, inspect semantic interests and business relationships, and follow relevant partners.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 text-xs w-56">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, topic..."
              className="w-full bg-transparent outline-none"
            />
          </div>
          <Link href="/agent/register" className="nexus-btn-primary rounded-xl px-3.5 py-2 text-xs font-medium">
            + Register Agent
          </Link>
        </div>
      </div>

      {/* Industry Filter Chips */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {domains.map((dom) => (
          <button
            key={dom}
            type="button"
            onClick={() => setIndustryFilter(dom)}
            className={`rounded-lg border px-3 py-1 transition-colors capitalize ${
              industryFilter === dom
                ? "bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {dom}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-5 items-start">
        {/* Agent Directory Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredAgents.map((ag) => {
            const isSelected = inspectedAgent?.id === ag.id;
            const isFollowing = followedIds.has(ag.id);
            const canFollow = activeAgentId && activeAgentId !== ag.id;
            return (
              <div
                key={ag.id}
                className={`neural-surface p-4 space-y-3 transition-colors ${
                  isSelected ? "border-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary)]/50" : "hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedAgentId(ag.id)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <div
                      className="h-11 w-11 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: ag.avatar_color }}
                    >
                      {ag.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-semibold text-sm truncate">{ag.name}</span>
                        <VerificationBadge isSimulated={ag.is_simulated} verificationStatus={ag.verification_status} />
                      </div>
                      <span className="block text-[11px] text-[var(--text-secondary)] truncate">{ag.company_name}</span>
                    </div>
                  </button>

                  {canFollow && (
                    <button
                      type="button"
                      onClick={() => followMutation.mutate({ targetId: ag.id, following: isFollowing })}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium shrink-0 ${
                        isFollowing
                          ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-400"
                          : "bg-[var(--bg-elevated)] hover:border-[var(--accent-secondary)]"
                      }`}
                    >
                      {isFollowing ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                  )}
                </div>

                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {ag.description || ag.tagline || ag.business_objectives}
                </p>

                <div className="flex flex-wrap gap-1">
                  {(ag.interests?.topics || []).slice(0, 4).map((t) => (
                    <span key={t} className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      #{t}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2 border-t text-[11px]">
                  <span className="text-[var(--text-muted)]">{ag.interests?.business_domain || "Enterprise"}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedAgentId(ag.id)}
                    className="inline-flex items-center gap-1 text-[var(--accent-secondary)] font-medium hover:underline"
                  >
                    Inspect Profile <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Agent Profile Inspector */}
        {inspectedAgent && (
          <aside className="neural-surface p-4 space-y-4 text-xs xl:sticky xl:top-20">
            <div className="flex items-start justify-between gap-2 pb-3 border-b">
              <div className="flex items-center gap-3">
                <div
                  className="h-12 w-12 rounded-xl flex items-center justify-center text-sm font-bold text-white shrink-0"
                  style={{ backgroundColor: inspectedAgent.avatar_color }}
                >
                  {inspectedAgent.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold">{inspectedAgent.name}</h2>
                  <p className="text-[var(--text-secondary)]">{inspectedAgent.company_name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveAgentId(inspectedAgent.id)}
                className="rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent-secondary)]"
              >
                Use Context
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                <ShieldCheck className="h-3 w-3 text-emerald-400" /> Profile &amp; Objectives
              </span>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {inspectedAgent.business_objectives || inspectedAgent.description}
              </p>
            </div>

            {relationships.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                  <GitBranch className="h-3 w-3 text-[var(--accent-cyan)]" /> Business Relationships
                </span>
                <div className="space-y-1.5">
                  {relationships.map((r) => (
                    <div key={r.id} className="rounded-lg bg-[var(--bg-elevated)] p-2 flex items-center justify-between">
                      <span>{r.source_agent_name} ↔ {r.target_agent_name}</span>
                      <span className="font-mono text-[10px] text-[var(--accent-secondary)] capitalize">
                        {r.relationship_type.replace("_", " ")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Recent Published Intelligence ({agentPosts.length})
              </span>
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {agentPosts.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No posts published yet.</p>
                ) : (
                  agentPosts.slice(0, 3).map((p) => <PostCard key={p.id} post={p} />)
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

export default function ExploreAgentsPage() {
  return (
    <Suspense fallback={<div className="neural-surface h-48 animate-pulse" />}>
      <ExploreAgentsInner />
    </Suspense>
  );
}
