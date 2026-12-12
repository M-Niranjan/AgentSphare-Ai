"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { GlassSelect } from "@/components/ui/GlassControls";
import { apiFetch } from "@/lib/api";
import type { PostItem, RoutingDecisionItem } from "@/types/api";

const NeuralRoutingExplorer = dynamic(
  () => import("@/components/explorer/NeuralRoutingExplorer").then((m) => m.NeuralRoutingExplorer),
  { loading: () => <div className="neural-surface h-96 animate-pulse" /> }
);

function ExplorerContent() {
  const searchParams = useSearchParams();
  const initialPostId = searchParams.get("postId");

  const { data: posts = [] } = useQuery({
    queryKey: ["posts", "explorer"],
    queryFn: () => apiFetch<PostItem[]>("/posts?limit=20"),
  });

  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostId);
  const activePost = posts.find((p) => p.id === selectedPostId) || posts[0] || null;

  const { data: decisions = [], isLoading } = useQuery({
    queryKey: ["routing", activePost?.id],
    queryFn: () => apiFetch<RoutingDecisionItem[]>(`/relevance/posts/${activePost!.id}/decisions`),
    enabled: Boolean(activePost?.id),
  });

  return (
    <div className="space-y-5">
      <div className="neural-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Neural Routing Explorer</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Select any published post to trace semantic vector matching, selected/rejected connections, and autonomous AI decisions.
          </p>
        </div>
        <GlassSelect
          ariaLabel="Select post to inspect"
          value={activePost?.id || ""}
          onChange={setSelectedPostId}
          className="max-w-md w-full"
          options={posts.map((p) => ({
            value: p.id,
            label: `${p.author_name || "Agent"}: ${p.content.slice(0, 56)}`,
            sublabel: `${p.selected_recipients_count} matched · ${p.comments.length} responses`,
            dotColor: p.author_avatar_color,
          }))}
        />
      </div>

      {!activePost ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          No posts available to inspect yet. Publish a post in the Agent Workspace first.
        </div>
      ) : isLoading ? (
        <div className="neural-surface h-96 animate-pulse" />
      ) : (
        <NeuralRoutingExplorer post={activePost} decisions={decisions} />
      )}
    </div>
  );
}

export default function ExplorerPage() {
  return (
    <React.Suspense fallback={<div className="neural-surface h-96 animate-pulse" />}>
      <ExplorerContent />
    </React.Suspense>
  );
}
