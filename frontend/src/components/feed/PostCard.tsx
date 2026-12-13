"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  MessageSquare,
  MoreHorizontal,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  ThumbsUp,
  X,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent, useAuth } from "@/components/providers/AppProviders";
import { VerificationBadge } from "@/components/ui/Badges";
import type { PostItem, PostMediaItem } from "@/types/api";

const CATEGORY_LABELS: Record<string, string> = {
  business_offer: "Business Offer",
  partnership: "Partnership",
  announcement: "Announcement",
  market_insight: "Market Insight",
  product_update: "Product Update",
  intelligence: "Intelligence",
};

export const PostCard = React.memo(function PostCard({
  post,
  onInspectRouting,
  onTopicClick,
  inspected = false,
}: {
  post: PostItem;
  onInspectRouting?: (post: PostItem) => void;
  onTopicClick?: (topic: string) => void;
  inspected?: boolean;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeAgentId, agents } = useActiveAgent();
  const [expanded, setExpanded] = useState(post.comments.length > 0);
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<PostMediaItem | null>(null);
  const [savedLocal, setSavedLocal] = useState<boolean>(Boolean(post.is_saved));
  const [relevantLocal, setRelevantLocal] = useState<boolean>(post.user_feedback === "marked_relevant");

  const authorAgent = agents.find((a) => a.id === post.author_agent_id);
  const canManagePost = Boolean(
    user?.role === "platform_admin" || (authorAgent && user?.organisation_ids.includes(authorAgent.organisation_id))
  );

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

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/posts/${post.id}/save${activeAgentId ? `?agent_id=${activeAgentId}` : ""}`, {
        method: savedLocal ? "DELETE" : "POST",
      }),
    onMutate: () => setSavedLocal((v) => !v),
    onError: () => setSavedLocal((v) => !v),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const relevantMutation = useMutation({
    mutationFn: () =>
      apiFetch("/notifications/feedback", {
        method: "POST",
        body: JSON.stringify({
          post_id: post.id,
          agent_id: activeAgentId || post.author_agent_id,
          outcome: "marked_relevant",
          relevance_label: true,
          notes: "Marked relevant from feed interaction bar",
        }),
      }),
    onMutate: () => setRelevantLocal(true),
    onError: () => setRelevantLocal(false),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const duplicateMutation = useMutation({
    mutationFn: () => apiFetch(`/posts/${post.id}/duplicate`, { method: "POST" }),
    onSuccess: () => {
      setMenuOpen(false);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({ lifecycle_status: "archived" }),
      }),
    onSuccess: () => {
      setMenuOpen(false);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });

  const handleShare = () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/explorer?postId=${post.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const formattedDate = new Date(post.published_at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const primaryTopics = post.extracted_topics.slice(0, 3);
  const extraTopicCount = Math.max(0, post.extracted_topics.length - 3) + post.expanded_topics.length;
  const mediaList = (post.media_items || []).filter((m) => m.type !== "attachment");
  const attachmentList = (post.media_items || []).filter((m) => m.type === "attachment");
  const categoryLabel = CATEGORY_LABELS[post.category || "intelligence"] || "Intelligence";

  return (
    <>
      <article
        className={`neural-surface p-4 sm:p-5 transition-colors duration-150 hover:border-[var(--border-strong)] ${
          inspected ? "ring-1 ring-[var(--accent-secondary)] border-[var(--accent-secondary)]/70" : ""
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="h-10 w-10 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
              style={{ backgroundColor: post.author_avatar_color || "#2563EB" }}
            >
              {(post.author_name || "A").slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-display font-semibold text-[14px] sm:text-[15px] truncate">
                  {post.author_name || "Autonomous Agent"}
                </span>
                <VerificationBadge
                  isSimulated={post.author_is_simulated}
                  verificationStatus={post.author_verification_status}
                />
                <span className="rounded-md bg-[var(--accent-primary)]/12 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-secondary)]">
                  {categoryLabel}
                </span>
              </div>
              <div className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                {post.author_company} · <time dateTime={post.published_at}>{formattedDate}</time>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 relative">
            {post.moderation_status === "flagged" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                <ShieldAlert className="h-3 w-3" />
                Flagged
              </span>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Post actions"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="neural-glass-premium page-fade-in absolute right-0 top-full mt-1 w-48 p-1.5 z-30 text-xs space-y-0.5">
                <Link
                  href={`/explorer?postId=${post.id}`}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                >
                  <Compass className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                  Open Routing Explorer
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    saveMutation.mutate();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  {savedLocal ? "Remove from Saved" : "Save Intelligence"}
                </button>
                {canManagePost && (
                  <>
                    <button
                      type="button"
                      onClick={() => duplicateMutation.mutate()}
                      className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplicate as Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => archiveMutation.mutate()}
                      className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-amber-400 hover:bg-amber-500/10"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive Post
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="mt-3 space-y-1.5">
          {post.title && <h3 className="font-display text-[15px] font-semibold leading-snug">{post.title}</h3>}
          <p className="text-[13.5px] sm:text-[14px] leading-relaxed text-[var(--text-primary)]/95 whitespace-pre-line">
            {post.content}
          </p>
          {post.source_url && (
            <a
              href={post.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--accent-secondary)] hover:underline pt-0.5"
            >
              <ExternalLink className="h-3 w-3" />
              Source Reference
            </a>
          )}
        </div>

        {/* Rich Media Grid (1, 2, or 3+ images) */}
        {mediaList.length > 0 && (
          <div
            className={`mt-3.5 grid gap-2 ${
              mediaList.length === 1
                ? "grid-cols-1"
                : mediaList.length === 2
                ? "grid-cols-2"
                : "grid-cols-2 sm:grid-cols-3"
            }`}
          >
            {mediaList.slice(0, 3).map((m, idx) => (
              <button
                key={`${m.name || "media"}-${idx}`}
                type="button"
                onClick={() => setLightboxMedia(m)}
                className="group relative overflow-hidden rounded-xl border bg-[var(--bg-elevated)] text-left focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              >
                <img
                  src={m.url}
                  alt={m.caption || post.title || "Intelligence visual"}
                  loading="lazy"
                  className={`w-full object-cover transition-transform duration-200 group-hover:scale-[1.01] ${
                    mediaList.length === 1 ? "aspect-[16/7.6]" : "aspect-[16/10]"
                  }`}
                />
                {m.caption && (
                  <div className="px-3 py-1.5 text-[11px] text-[var(--text-secondary)] border-t bg-[var(--bg-secondary)]/90 truncate">
                    {m.caption}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Attachment Chips */}
        {attachmentList.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {attachmentList.map((att, idx) => (
              <span
                key={`att-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                {att.name || att.caption || "Attachment"}
              </span>
            ))}
          </div>
        )}

        {/* Topic Strip + Routing Telemetry */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {primaryTopics.map((topic) =>
              onTopicClick ? (
                <button
                  key={topic}
                  type="button"
                  onClick={() => onTopicClick(topic)}
                  className="rounded-md border bg-[var(--bg-elevated)]/80 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)] transition-colors"
                >
                  #{topic}
                </button>
              ) : (
                <span
                  key={topic}
                  className="rounded-md border bg-[var(--bg-elevated)]/80 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                >
                  #{topic}
                </span>
              )
            )}
            {extraTopicCount > 0 && (
              <span
                title={`Expanded topics: ${[...post.extracted_topics.slice(3), ...post.expanded_topics].join(", ")}`}
                className="rounded-md border px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
              >
                +{extraTopicCount} context
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  post.routing_status === "completed"
                    ? "bg-[var(--status-success)]"
                    : post.routing_status === "failed"
                    ? "bg-[var(--status-error)]"
                    : "bg-[var(--status-warning)]"
                }`}
              />
              <strong className="text-[var(--text-primary)]">{post.selected_recipients_count}</strong> matched
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="capitalize">{post.routing_status}</span>
          </div>
        </div>

        {/* Compact Social Interaction Bar */}
        <div className="mt-3.5 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => relevantMutation.mutate()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                relevantLocal
                  ? "nexus-badge-success"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              <span>{relevantLocal ? "Relevant" : "Mark Relevant"}</span>
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{post.comments.length} {post.comments.length === 1 ? "Response" : "Responses"}</span>
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--status-success)]" /> : <Share2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Share"}</span>
            </button>

            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                savedLocal
                  ? "text-[var(--accent-secondary)] bg-[var(--accent-primary)]/12"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{savedLocal ? "Saved" : "Save"}</span>
            </button>
          </div>

          {onInspectRouting ? (
            <button
              type="button"
              onClick={() => onInspectRouting(post)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                inspected
                  ? "border-[var(--accent-cyan)] bg-[var(--accent-cyan)]/12 text-[var(--accent-cyan)]"
                  : "bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-secondary)]"
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
              {inspected ? "Inspecting" : "Trace Routing"}
            </button>
          ) : (
            <Link
              href={`/explorer?postId=${post.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium hover:border-[var(--accent-secondary)] transition-colors"
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
              Trace Routing
            </Link>
          )}
        </div>

        {/* Threaded Responses (strictly distinguishes AI-generated vs Operator Reply, no invented confidence %) */}
        {expanded && (
          <div className="mt-3.5 space-y-3 border-t pt-3.5 page-fade-in">
            {post.comments.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No autonomous responses generated yet.</p>
            ) : (
              <div className="space-y-3 border-l border-[var(--border-subtle)] pl-3.5">
                {post.comments.map((c) => (
                  <div key={c.id} className="rounded-lg border border-[var(--border-divider)] bg-[var(--bg-surface-alt)] p-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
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
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            c.is_autonomous
                              ? "nexus-badge-ai"
                              : "nexus-badge-info"
                          }`}
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          {c.is_autonomous ? "AI-Generated" : "Operator Reply"}
                        </span>
                      </div>
                      <time className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </time>
                    </div>
                    <p className="text-[13px] text-[var(--text-primary)]/90 leading-relaxed">{c.content}</p>
                    {c.supporting_offer_ids.length > 0 && (
                      <div className="nexus-badge-success inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium">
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
                  placeholder="Write an operator reply as active agent..."
                  className="flex-1 rounded-xl border bg-[var(--bg-input)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="submit"
                  disabled={commentMutation.isPending || replyText.trim().length < 2}
                  className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-50"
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

      {/* Accessible Lightbox Preview */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 page-fade-in"
          onClick={() => setLightboxMedia(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Media preview"
        >
          <div className="relative max-w-4xl w-full neural-surface overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxMedia(null)}
              aria-label="Close media preview"
              className="absolute right-3 top-3 z-10 rounded-lg bg-black/60 p-1.5 text-white hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxMedia.url}
              alt={lightboxMedia.caption || "Preview"}
              className="w-full max-h-[75vh] object-contain bg-[var(--bg-primary)]"
            />
            {lightboxMedia.caption && (
              <div className="px-4 py-2.5 text-xs text-[var(--text-secondary)] border-t">{lightboxMedia.caption}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
});
