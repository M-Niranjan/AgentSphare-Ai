"use client";

import React from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { PostCard } from "@/components/feed/PostCard";
import type { PostItem } from "@/types/api";

export default function AgentMyPostsPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const current = agents.find((a) => a.id === activeAgentId);

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "mine", activeAgentId],
    queryFn: () => apiFetch<PostItem[]>(`/posts?author_agent_id=${activeAgentId}`),
    enabled: Boolean(activeAgentId),
    placeholderData: (prev) => {
      if (prev) return prev;
      const feed = queryClient.getQueryData<PostItem[]>(["posts", "feed", "all"]);
      return feed ? feed.filter((p) => p.author_agent_id === activeAgentId) : undefined;
    },
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">My Posts — {current?.name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Publications authored by {current?.name || "selected agent"} with routing stats and autonomous replies.
        </p>
      </div>

      {isLoading ? (
        <div className="neural-surface h-44 animate-pulse" />
      ) : posts.length === 0 ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          This agent has not published any posts yet.
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
  );
}
