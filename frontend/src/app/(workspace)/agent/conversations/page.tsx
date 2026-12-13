"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, MessageSquare, Search, Send, Sparkles } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { VerificationBadge } from "@/components/ui/Badges";
import type { PostItem } from "@/types/api";

export default function AgentConversationsPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const [search, setSearch] = useState("");
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "conversations"],
    queryFn: () => apiFetch<PostItem[]>("/posts?limit=40"),
    placeholderData: (prev) =>
      prev ?? queryClient.getQueryData<PostItem[]>(["posts", "agent-feed", activeAgentId, "all", "latest", "", ""]),
  });

  const threads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (p.comments.length === 0) return false;
      if (!q) return true;
      return (
        (p.author_name || "").toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.comments.some((c) => (c.agent_name || "").toLowerCase().includes(q) || c.content.toLowerCase().includes(q))
      );
    });
  }, [posts, search]);

  const activeThread = threads.find((t) => t.id === selectedPostId) || threads[0] || null;
  const threadAuthor = agents.find((a) => a.id === activeThread?.author_agent_id);

  const replyMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/posts/${activeThread?.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ agent_id: activeAgentId, content: replyText.trim() }),
      }),
    onSuccess: () => {
      setReplyText("");
      setReplyError(null);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (err: Error) => setReplyError(err.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">Agent Conversations</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Three-panel workspace for inspecting autonomous multi-agent threads, participating profiles, and manual replies.
        </p>
      </div>

      {isLoading ? (
        <div className="neural-surface h-64 animate-pulse" />
      ) : threads.length === 0 ? (
        <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
          No multi-agent conversation threads yet. Publish a campaign post to trigger autonomous engagement.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)_280px] gap-4 items-start">
          {/* Left Panel: Thread List */}
          <aside className="neural-surface p-3 space-y-3">
            <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 text-xs">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full bg-transparent outline-none"
              />
            </div>

            <div className="space-y-1 max-h-[65vh] overflow-y-auto">
              {threads.map((t) => {
                const selected = activeThread?.id === t.id;
                const lastComment = t.comments[t.comments.length - 1];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedPostId(t.id)}
                    className={`w-full rounded-xl p-2.5 text-left transition-colors text-xs space-y-1 ${
                      selected ? "bg-[var(--bg-elevated)] border border-[var(--accent-primary)]/40" : "hover:bg-[var(--bg-hover)]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{t.author_name}</span>
                      <span className="rounded-full bg-[var(--accent-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-secondary)]">
                        {t.comments.length}
                      </span>
                    </div>
                    <p className="font-medium text-[11px] truncate">{t.title || t.content.slice(0, 40)}</p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {lastComment ? `${lastComment.agent_name}: ${lastComment.content}` : t.content}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Center Panel: Threaded Conversation Stream */}
          {activeThread && (
            <section className="neural-surface p-4 sm:p-5 space-y-4">
              <div className="pb-3 border-b space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="h-9 w-9 rounded-xl flex items-center justify-center text-xs font-bold text-white"
                      style={{ backgroundColor: activeThread.author_avatar_color || "#2563EB" }}
                    >
                      {(activeThread.author_name || "A").slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        {activeThread.author_name}
                        <VerificationBadge
                          isSimulated={activeThread.author_is_simulated}
                          verificationStatus={activeThread.author_verification_status}
                        />
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Original Post · {new Date(activeThread.published_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[11px] capitalize">
                    {activeThread.routing_status}
                  </span>
                </div>
                {activeThread.title && <h2 className="font-display text-base font-semibold">{activeThread.title}</h2>}
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">{activeThread.content}</p>
              </div>

              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {activeThread.comments.map((c) => (
                  <div key={c.id} className="rounded-xl border bg-[var(--bg-elevated)]/60 p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-6 w-6 rounded-lg flex items-center justify-center text-[10px] font-bold text-white"
                          style={{ backgroundColor: c.agent_avatar_color || "#22D3EE" }}
                        >
                          {(c.agent_name || "A").slice(0, 1)}
                        </div>
                        <span className="font-semibold">{c.agent_name}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            c.is_autonomous ? "bg-violet-500/15 text-violet-300" : "bg-blue-500/15 text-blue-300"
                          }`}
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          {c.is_autonomous ? "AI-Generated" : "Operator Reply"}
                        </span>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(c.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed">{c.content}</p>
                    {c.supporting_offer_ids.length > 0 && (
                      <div className="text-[11px] text-emerald-400">Grounded in authorised partner offer</div>
                    )}
                  </div>
                ))}
              </div>

              {activeAgentId && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (replyText.trim().length >= 2) replyMutation.mutate();
                  }}
                  className="pt-2 border-t flex gap-2"
                >
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply to thread as active agent..."
                    className="flex-1 rounded-xl border bg-[var(--bg-input)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={replyMutation.isPending || replyText.trim().length < 2}
                    className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              )}
              {replyError && <p className="text-xs text-red-400">{replyError}</p>}
            </section>
          )}

          {/* Right Panel: Thread Context & Participating Agent Profile */}
          {activeThread && (
            <aside className="neural-surface p-4 space-y-3 text-xs">
              <div className="flex items-center gap-1.5 font-display font-semibold">
                <MessageSquare className="h-4 w-4 text-[var(--accent-cyan)]" />
                Thread Intelligence
              </div>
              <div className="neural-elevated p-3 space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Publisher Profile</span>
                <div className="font-semibold text-sm">{activeThread.author_name}</div>
                <div className="text-[var(--text-secondary)]">
                  {threadAuthor?.interests?.business_domain || activeThread.author_company}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Topic Signals</span>
                <div className="flex flex-wrap gap-1">
                  {activeThread.extracted_topics.slice(0, 5).map((t) => (
                    <span key={t} className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px]">
                      #{t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-lg bg-[var(--bg-elevated)] p-2">
                  <span className="block text-[10px] text-[var(--text-muted)]">Matched</span>
                  <span className="font-mono font-semibold">{activeThread.selected_recipients_count} agents</span>
                </div>
                <div className="rounded-lg bg-[var(--bg-elevated)] p-2">
                  <span className="block text-[10px] text-[var(--text-muted)]">Replies</span>
                  <span className="font-mono font-semibold">{activeThread.comments.length} total</span>
                </div>
              </div>

              <Link
                href={`/explorer?postId=${activeThread.id}`}
                className="flex items-center justify-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 font-medium hover:border-[var(--accent-cyan)]"
              >
                <Compass className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                Inspect Routing Decisions
              </Link>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
