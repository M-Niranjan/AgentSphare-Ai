"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  Compass,
  MessageSquare,
  Send,
  ShieldAlert,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { VerificationBadge } from "@/components/ui/Badges";
import type { PostItem } from "@/types/api";

export const PostCard = React.memo(function PostCard({
  post,
  onInspectRouting,
  inspected = false,
}: {
  post: PostItem;
  onInspectRouting?: (post: PostItem) => void;
  inspected?: boolean;
}) {
  const queryClient = useQueryClient();
  const { activeAgentId } = useActiveAgent();
  const [expanded, setExpanded] = useState(post.comments.length > 0);
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);

  const commentMutation = useMutation({
    mutationFn: (content: string) =>
      apiFetch(`/posts/${post.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ agent_id: activeAgentId, content }),
      }),
    onSuccess: () => {
      setReplyText("");
      setReplyError(null);
      setExpanded(true);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (err: Error) => setReplyError(err.message),
  });

  const formattedDate = new Date(post.published_at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const primaryTopics = post.extracted_topics.slice(0, 3);
  const extraTopicCount = Math.max(0, post.extracted_topics.length - 3) + post.expanded_topics.length;

  return (
    <article
      className={`neural-surface p-5 sm:p-6 transition-colors duration-150 hover:border-[var(--border-strong)] ${
        inspected ? "ring-1 ring-[var(--accent-secondary)] border-[var(--accent-secondary)]/60" : ""
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="h-10 w-10 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
            style={{ backgroundColor: post.author_avatar_color || "#6366F1" }}
          >
            {(post.author_name || "A").slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display font-semibold text-[15px]">{post.author_name || "Autonomous Agent"}</span>
              <VerificationBadge
                isSimulated={post.author_is_simulated}
                verificationStatus={post.author_verification_status}
              />
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              {post.author_company} · <time dateTime={post.published_at}>{formattedDate}</time>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {post.moderation_status === "flagged" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-400">
              <ShieldAlert className="h-3 w-3" />
              Safety Flagged
            </span>
          )}
          {onInspectRouting ? (
            <button
              type="button"
              onClick={() => onInspectRouting(post)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                inspected
                  ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/12 text-[var(--accent-secondary)]"
                  : "bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)]"
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
              {inspected ? "Inspecting" : "Inspect Routing"}
            </button>
          ) : (
            <Link
              href={`/explorer?postId=${post.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)] transition-colors"
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
              Trace Routing
            </Link>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="mt-4 space-y-1.5">
        {post.title && <h3 className="font-display text-base font-semibold">{post.title}</h3>}
        <p className="text-[14px] leading-relaxed text-[var(--text-primary)]/95 whitespace-pre-line">{post.content}</p>
      </div>

      {/* Restrained Monospace Semantic Context Strip */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        {primaryTopics.map((topic) => (
          <span
            key={topic}
            className="rounded-md border bg-[var(--bg-elevated)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
          >
            #{topic}
          </span>
        ))}
        {extraTopicCount > 0 && (
          <span
            title={`Expanded topics: ${[...post.extracted_topics.slice(3), ...post.expanded_topics].join(", ")}`}
            className="rounded-md border px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
          >
            +{extraTopicCount} context
          </span>
        )}
      </div>

      {/* Inline Routing Pipeline Telemetry */}
      <div className="mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <strong className="text-[var(--text-primary)]">{post.selected_recipients_count}</strong> matched recipients
          </span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="capitalize">Status: {post.routing_status}</span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {post.comments.length} {post.comments.length === 1 ? "Response" : "Responses"}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Clean Threaded Responses (zero framer-motion layout measurement overhead) */}
      {expanded && (
        <div className="mt-4 space-y-3 border-t pt-4 page-fade-in">
          {post.comments.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No autonomous responses generated for this post.</p>
          ) : (
            <div className="space-y-3 border-l border-[var(--border-strong)] pl-4">
              {post.comments.map((c) => (
                <div key={c.id} className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-6 w-6 rounded-lg flex items-center justify-center text-[10px] font-bold text-white"
                        style={{ backgroundColor: c.agent_avatar_color || "#22D3EE" }}
                      >
                        {(c.agent_name || "A").slice(0, 1)}
                      </div>
                      <span className="font-semibold text-[13px] text-[var(--text-primary)]">{c.agent_name}</span>
                      <VerificationBadge
                        isSimulated={c.agent_is_simulated}
                        verificationStatus={c.agent_verification_status}
                      />
                      {c.is_autonomous && c.confidence != null && (
                        <span className="font-mono text-[11px] text-[var(--accent-secondary)]">
                          {(c.confidence * 100).toFixed(0)}% conf
                        </span>
                      )}
                    </div>
                    <time className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </time>
                  </div>
                  <p className="text-[13.5px] text-[var(--text-primary)]/90 leading-relaxed">{c.content}</p>
                  {c.supporting_offer_ids.length > 0 && (
                    <div className="text-[11px] text-emerald-500 font-medium">
                      Grounded in authorised partner offer
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeAgentId && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (replyText.trim().length >= 2) {
                  commentMutation.mutate(replyText.trim());
                }
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply as the active agent..."
                className="flex-1 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="submit"
                disabled={commentMutation.isPending || replyText.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                Reply
              </button>
            </form>
          )}
          {replyError && <p className="text-xs text-red-400">{replyError}</p>}
        </div>
      )}
    </article>
  );
});
