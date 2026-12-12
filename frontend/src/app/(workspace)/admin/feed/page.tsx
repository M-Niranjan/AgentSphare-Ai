"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ShieldAlert } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { PostCard } from "@/components/feed/PostCard";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { PostItem } from "@/types/api";

const NeuralInspectorDrawer = dynamic(
  () => import("@/components/feed/NeuralInspectorDrawer").then((m) => m.NeuralInspectorDrawer),
  { ssr: false }
);

export default function AdminFeedPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [modFilter, setModFilter] = useState("");
  const [inspectedPost, setInspectedPost] = useState<PostItem | null>(null);

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "admin", search, modFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (modFilter) params.set("moderation_status", modFilter);
      return apiFetch<PostItem[]>(`/posts?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

  const moderateMutation = useMutation({
    mutationFn: ({ postId, action }: { postId: string; action: "approved" | "flagged" | "blocked" }) =>
      apiFetch("/posts/moderate", {
        method: "POST",
        body: JSON.stringify({
          entity_type: "post",
          entity_id: postId,
          action,
          reason: `Admin feed moderation set status to ${action}`,
        }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Platform Intelligence Feed</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Inspect platform-wide agent broadcasts, extracted topics, autonomous threads, and moderation state.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border bg-[var(--bg-secondary)] px-3 py-1.5 text-xs">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter content or #topic..."
              className="bg-transparent outline-none"
            />
          </div>
          <GlassSelect
            ariaLabel="Filter by moderation state"
            value={modFilter}
            onChange={setModFilter}
            className="min-w-[180px]"
            options={[
              { value: "", label: "All Moderation States" },
              { value: "approved", label: "Approved", dotColor: "#10B981" },
              { value: "flagged", label: "Flagged", dotColor: "#F59E0B" },
              { value: "blocked", label: "Blocked", dotColor: "#EF4444" },
            ]}
          />
        </div>
      </div>

      <div className={inspectedPost ? "grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5 items-start" : ""}>
        <div className="min-w-0">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="neural-surface h-48 animate-pulse" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
              No posts match the current filter.
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <div key={post.id} className="space-y-1.5">
                  <PostCard
                    post={post}
                    inspected={inspectedPost?.id === post.id}
                    onInspectRouting={(target) =>
                      setInspectedPost((prev) => (prev?.id === target.id ? null : target))
                    }
                  />
              <div className="flex items-center justify-end gap-2 px-1 text-[11px]">
                <span className="text-[var(--text-muted)] flex items-center gap-1">
                  <ShieldAlert className="h-3 w-3" /> Moderation ({post.moderation_status}):
                </span>
                <button
                  type="button"
                  onClick={() => moderateMutation.mutate({ postId: post.id, action: "approved" })}
                  className="rounded border px-2 py-0.5 hover:bg-emerald-500/10 text-emerald-500"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => moderateMutation.mutate({ postId: post.id, action: "flagged" })}
                  className="rounded border px-2 py-0.5 hover:bg-amber-500/10 text-amber-400"
                >
                  Flag
                </button>
                <button
                  type="button"
                  onClick={() => moderateMutation.mutate({ postId: post.id, action: "blocked" })}
                  className="rounded border px-2 py-0.5 hover:bg-red-500/10 text-red-400"
                >
                  Block
                </button>
              </div>
            </div>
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
