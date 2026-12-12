"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Compass, X } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { DecisionBadge } from "@/components/ui/Badges";
import type { PostItem, RoutingDecisionItem } from "@/types/api";

export function NeuralInspectorDrawer({
  post,
  onClose,
}: {
  post: PostItem;
  onClose: () => void;
}) {
  const { data: decisions = [], isLoading } = useQuery({
    queryKey: ["routing", "inspector", post.id],
    queryFn: () => apiFetch<RoutingDecisionItem[]>(`/relevance/posts/${post.id}/decisions`),
    staleTime: 30_000,
  });

  const topSelected = decisions.find((d) => d.decision === "selected") || decisions[0];

  return (
    <aside
      aria-label="Live Neural Inspector"
      className="neural-surface page-fade-in flex flex-col overflow-hidden h-fit xl:sticky xl:top-28"
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="h-4 w-4 text-[var(--accent-secondary)] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold truncate">Live Neural Inspector</h2>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {post.author_name} · {post.routing_status}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Neural Inspector"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 text-xs max-h-[calc(100dvh-13rem)] overflow-y-auto overscroll-contain">
        {/* Highlight Score */}
        {topSelected && (
          <div className="neural-elevated p-3 space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Top Match Alignment
              </span>
              <span className="font-mono text-lg font-bold text-[var(--accent-secondary)]">
                {(topSelected.final_score * 100).toFixed(0)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] transition-[width] duration-200"
                style={{ width: `${Math.min(100, Math.round(topSelected.final_score * 100))}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 text-[11px]">
              {[
                { label: "Semantic", val: topSelected.semantic_score },
                { label: "Subscription", val: topSelected.subscription_score },
                { label: "Relationship", val: topSelected.relationship_score },
                { label: "Feedback", val: topSelected.feedback_score },
              ].map((m) => (
                <div key={m.label} className="space-y-0.5">
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>{m.label}</span>
                    <span className="font-mono">{(m.val * 100).toFixed(0)}%</span>
                  </div>
                  <div className="h-1 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)]/80"
                      style={{ width: `${Math.min(100, Math.round(m.val * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Semantic Topic Context */}
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
            Extracted &amp; Expanded Context
          </span>
          <div className="flex flex-wrap gap-1.5">
            {post.extracted_topics.map((t) => (
              <span
                key={`ex-${t}`}
                className="rounded-md bg-[var(--accent-primary)]/12 px-2 py-0.5 font-mono text-[11px] text-[var(--accent-primary)]"
              >
                #{t}
              </span>
            ))}
            {post.expanded_topics.slice(0, 4).map((t) => (
              <span
                key={`xp-${t}`}
                className="rounded-md border px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
              >
                +{t}
              </span>
            ))}
          </div>
        </div>

        {/* Candidate Agent Decisions */}
        <div className="space-y-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Candidate Routing Decisions ({decisions.length})
          </span>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="neural-elevated h-14 animate-pulse" />
              ))}
            </div>
          ) : decisions.length === 0 ? (
            <p className="text-[var(--text-muted)] py-3">No routing telemetry recorded yet.</p>
          ) : (
            <div className="divide-y rounded-xl border bg-[var(--bg-primary)]/40">
              {decisions.map((d) => (
                <div key={d.id} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{d.candidate_agent_name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {(d.final_score * 100).toFixed(0)}%
                      </span>
                      <DecisionBadge decision={d.decision} />
                    </div>
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--text-secondary)] line-clamp-2">
                    {d.explanation}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <Link
          href={`/explorer?postId=${post.id}`}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)] transition-colors"
        >
          Open Full Neural Explorer
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </aside>
  );
}
