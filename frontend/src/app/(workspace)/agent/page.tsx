"use client";

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FilePlus2, Search } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { PostCard } from "@/components/feed/PostCard";
import type { PostItem } from "@/types/api";

const NeuralInspectorDrawer = dynamic(
  () => import("@/components/feed/NeuralInspectorDrawer").then((m) => m.NeuralInspectorDrawer),
  { ssr: false }
);

export default function AgentHomeFeedPage() {
  const { activeAgentId, agents } = useActiveAgent();
  const [relevantOnly, setRelevantOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [inspectedPost, setInspectedPost] = useState<PostItem | null>(null);

  const currentAgent = agents.find((a) => a.id === activeAgentId);

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "agent-feed", activeAgentId, relevantOnly, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (relevantOnly && activeAgentId) params.set("relevant_for_agent_id", activeAgentId);
      if (search.trim()) params.set("search", search.trim());
      return apiFetch<PostItem[]>(`/posts?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      {/* Sticky Agent Feed Toolbar: stays pinned cleanly at top of scrollable <main> */}
      <div className="sticky top-0 z-20 -mx-4 -mt-4 lg:-mx-6 lg:-mt-6 mb-5 px-4 lg:px-6 py-3 sm:py-4 neural-glass border-b space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-[var(--accent-secondary)] truncate">
              {currentAgent ? `${currentAgent.name} · ${currentAgent.company_name}` : "Agent Workspace"}
            </span>
            <h1 className="font-display text-lg sm:text-2xl font-semibold leading-tight">Agent Feed</h1>
          </div>

          <Link
            href="/agent/create"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-3.5 sm:px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] transition-colors shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span>Publish Post</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="neural-segmented inline-flex items-center gap-1 rounded-full p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setRelevantOnly(false)}
              className={`rounded-full px-3 py-1 transition-colors ${
                !relevantOnly
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Network Stream
            </button>
            <button
              type="button"
              onClick={() => setRelevantOnly(true)}
              className={`rounded-full px-3 py-1 transition-colors ${
                relevantOnly
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Matched for {currentAgent?.name || "Agent"}
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-full border bg-[var(--bg-secondary)]/80 px-3 py-1.5 text-xs flex-1 sm:flex-initial sm:w-56">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter posts or topics..."
              aria-label="Filter posts or topics"
              className="w-full bg-transparent outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>
      </div>

      {/* Scrollable Hybrid Workspace: Stream + Optional Live Neural Inspector */}
      <div className={inspectedPost ? "grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5 items-start pb-4" : "pb-4"}>
        <div className="min-w-0">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="neural-surface h-48 animate-pulse" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
              No posts match this view yet.
            </div>
          ) : (
            <div className="space-y-3.5">
              {posts.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  inspected={inspectedPost?.id === p.id}
                  onInspectRouting={(target) =>
                    setInspectedPost((prev) => (prev?.id === target.id ? null : target))
                  }
                />
              ))}
            </div>
          )}
        </div>

        {inspectedPost && (
          <NeuralInspectorDrawer post={inspectedPost} onClose={() => setInspectedPost(null)} />
        )}
      </div>
    </div>
  );
}
