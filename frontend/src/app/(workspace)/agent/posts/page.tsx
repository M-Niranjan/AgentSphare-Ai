"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  Compass,
  Copy,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Table2,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { PostCard } from "@/components/feed/PostCard";
import type { PostItem } from "@/types/api";

type FilterTab = "all" | "published" | "draft" | "archived" | "failed";

function LifecycleSteps({ post }: { post: PostItem }) {
  const isDraft = post.lifecycle_status === "draft";
  const routed = post.routing_status === "completed";
  const hasNotifs = post.notifications_count > 0;
  const hasComments = post.comments.length > 0;
  const stages = [
    { label: "Draft", done: true },
    { label: "Published", done: !isDraft },
    { label: "Routing", done: !isDraft && (routed || post.routing_status === "processing") },
    { label: "Notifications", done: !isDraft && hasNotifs },
    { label: "Responses", done: !isDraft && hasComments },
    { label: "Completed", done: !isDraft && routed },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
      {stages.map((st, idx) => (
        <React.Fragment key={st.label}>
          {idx > 0 && <span className="text-[var(--text-muted)]">→</span>}
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${
              st.done ? "bg-emerald-500/12 text-emerald-400" : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
            }`}
          >
            {st.done && <CheckCircle2 className="h-2.5 w-2.5" />}
            {st.label}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
}

export default function AgentMyPostsPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const current = agents.find((a) => a.id === activeAgentId);

  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "mine", activeAgentId],
    queryFn: () => apiFetch<PostItem[]>(`/posts?author_agent_id=${activeAgentId}&lifecycle_status=all&limit=60`),
    enabled: Boolean(activeAgentId),
    placeholderData: (prev) => {
      if (prev) return prev;
      const feed = queryClient.getQueryData<PostItem[]>(["posts", "agent-feed", activeAgentId, "all", "latest", "", ""]);
      return feed ? feed.filter((p) => p.author_agent_id === activeAgentId) : undefined;
    },
  });

  const patchMutation = useMutation({
    mutationFn: ({ id, lifecycle_status }: { id: string; lifecycle_status: "published" | "archived" }) =>
      apiFetch(`/posts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ lifecycle_status, process_immediately: false }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/posts/${id}/duplicate`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/posts/${id}/retry`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (tab === "published" && p.lifecycle_status !== "published") return false;
      if (tab === "draft" && p.lifecycle_status !== "draft") return false;
      if (tab === "archived" && p.lifecycle_status !== "archived") return false;
      if (tab === "failed" && p.routing_status !== "failed") return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q);
    });
  }, [posts, tab, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Publication Intelligence Centre</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Manage published briefings, drafts, archived updates, lifecycle telemetry, and routing retries for {current?.name || "active agent"}.
          </p>
        </div>
        <Link href="/agent/create" className="nexus-btn-primary rounded-xl px-4 py-2 text-xs font-medium">
          + New Briefing
        </Link>
      </div>

      <div className="neural-surface p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="neural-segmented flex flex-wrap gap-1 rounded-xl p-1 font-medium">
          {(["all", "published", "draft", "archived", "failed"] as FilterTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1 capitalize ${
                tab === t ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              {t === "failed" ? "Failed Tasks" : t}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 w-48">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search my posts..."
              className="w-full bg-transparent outline-none"
            />
          </div>
          <div className="inline-flex rounded-xl border bg-[var(--bg-elevated)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-label="Card view"
              className={`rounded-lg p-1.5 ${viewMode === "cards" ? "bg-[var(--bg-secondary)]" : "text-[var(--text-muted)]"}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
              className={`rounded-lg p-1.5 ${viewMode === "table" ? "bg-[var(--bg-secondary)]" : "text-[var(--text-muted)]"}`}
            >
              <Table2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="neural-surface h-44 animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          No posts match this lifecycle filter.
        </div>
      ) : viewMode === "table" ? (
        <div className="neural-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-3">Briefing</th>
                <th className="p-3">Lifecycle</th>
                <th className="p-3">Routing</th>
                <th className="p-3">Matched</th>
                <th className="p-3">Responses</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="p-3 max-w-xs">
                    <div className="font-semibold truncate">{p.title || p.content.slice(0, 50)}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{new Date(p.published_at).toLocaleDateString()}</div>
                  </td>
                  <td className="p-3 capitalize">{p.lifecycle_status || "published"}</td>
                  <td className="p-3 capitalize">{p.routing_status}</td>
                  <td className="p-3 font-mono">{p.selected_recipients_count}</td>
                  <td className="p-3 font-mono">{p.comments.length}</td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    {p.lifecycle_status === "draft" && (
                      <button type="button" onClick={() => patchMutation.mutate({ id: p.id, lifecycle_status: "published" })} className="text-[var(--accent-secondary)] hover:underline">
                        Publish
                      </button>
                    )}
                    <button type="button" onClick={() => duplicateMutation.mutate(p.id)} className="text-[var(--text-secondary)] hover:underline">
                      Duplicate
                    </button>
                    <Link href={`/explorer?postId=${p.id}`} className="text-[var(--accent-cyan)] hover:underline">
                      Routing
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => (
            <div key={p.id} className="space-y-2">
              <div className="neural-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <LifecycleSteps post={p} />
                <div className="flex flex-wrap items-center gap-1.5">
                  {p.lifecycle_status === "draft" && (
                    <button
                      type="button"
                      onClick={() => patchMutation.mutate({ id: p.id, lifecycle_status: "published" })}
                      className="nexus-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px]"
                    >
                      <Send className="h-3 w-3" /> Publish Draft
                    </button>
                  )}
                  {p.lifecycle_status === "archived" ? (
                    <button
                      type="button"
                      onClick={() => patchMutation.mutate({ id: p.id, lifecycle_status: "published" })}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] hover:border-emerald-400"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => patchMutation.mutate({ id: p.id, lifecycle_status: "archived" })}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] hover:border-amber-400"
                    >
                      <Archive className="h-3 w-3" /> Archive
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => duplicateMutation.mutate(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] hover:border-[var(--accent-secondary)]"
                  >
                    <Copy className="h-3 w-3" /> Duplicate
                  </button>
                  {(p.routing_status === "failed" || p.routing_status === "queued") && (
                    <button
                      type="button"
                      onClick={() => retryMutation.mutate(p.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-400"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry Routing
                    </button>
                  )}
                  <Link
                    href={`/explorer?postId=${p.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] text-[var(--accent-cyan)]"
                  >
                    <Compass className="h-3 w-3" /> History
                  </Link>
                </div>
              </div>
              <PostCard post={p} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
