"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FilePlus2,
  Handshake,
  Image as ImageIcon,
  Megaphone,
  Paperclip,
  Search,
  Send,
  Sparkles,
  Tag,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { AgentPulseStrip } from "@/components/feed/AgentPulseStrip";
import { PostCard } from "@/components/feed/PostCard";
import { RightIntelligencePanel } from "@/components/feed/RightIntelligencePanel";
import type { PostItem, PostMediaItem } from "@/types/api";

const NeuralInspectorDrawer = dynamic(
  () => import("@/components/feed/NeuralInspectorDrawer").then((m) => m.NeuralInspectorDrawer),
  { ssr: false }
);

const DEMO_BANNERS: PostMediaItem[] = [
  { url: "/assets/campaigns/swiggy-diwali-banner.svg", caption: "Simulated Demo · Festive Food Delivery Banner", type: "image", name: "swiggy-diwali.svg" },
  { url: "/assets/campaigns/flipkart-festive-electronics.svg", caption: "Simulated Demo · E-commerce Electronics Banner", type: "image", name: "flipkart-electronics.svg" },
  { url: "/assets/campaigns/phonepe-upi-network.svg", caption: "Simulated Demo · UPI Payment Rail Visual", type: "image", name: "phonepe-upi.svg" },
  { url: "/assets/campaigns/bajaj-ev-mobility.svg", caption: "Simulated Demo · EV Dealership Visual", type: "image", name: "bajaj-ev.svg" },
];

type FeedTab = "all" | "matched" | "saved";
type SortMode = "latest" | "relevance" | "engagement";

function AgentHomeFeedInner() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();

  const [tab, setTab] = useState<FeedTab>("all");
  const [sortBy, setSortBy] = useState<SortMode>("latest");
  const [search, setSearch] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [inspectedPost, setInspectedPost] = useState<PostItem | null>(null);

  // Compact inline composer state
  const [composerText, setComposerText] = useState("");
  const [composerTitle, setComposerTitle] = useState("");
  const [composerCategory, setComposerCategory] = useState<
    "intelligence" | "business_offer" | "announcement" | "partnership"
  >("intelligence");
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<PostMediaItem[]>([]);
  const [composerError, setComposerError] = useState<string | null>(null);

  const currentAgent = agents.find((a) => a.id === activeAgentId);

  // Restore saved feed tab / query filters cleanly
  useEffect(() => {
    const qTab = searchParams.get("tab");
    const qTopic = searchParams.get("topic");
    if (qTab === "saved" || qTab === "matched" || qTab === "all") {
      setTab(qTab);
    } else if (typeof window !== "undefined") {
      const savedTab = window.sessionStorage.getItem("agentsphere_feed_tab") as FeedTab | null;
      if (savedTab === "all" || savedTab === "matched" || savedTab === "saved") setTab(savedTab);
    }
    if (qTopic) setSelectedTopic(qTopic);
  }, [searchParams]);

  const changeTab = (next: FeedTab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("agentsphere_feed_tab", next);
    }
  };

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts", "agent-feed", activeAgentId, tab, sortBy, search, selectedTopic],
    queryFn: () => {
      const params = new URLSearchParams();
      if (activeAgentId) params.set("active_agent_id", activeAgentId);
      if (tab === "matched" && activeAgentId) params.set("relevant_for_agent_id", activeAgentId);
      if (tab === "saved") params.set("saved_only", "true");
      if (search.trim()) params.set("search", search.trim());
      if (selectedTopic.trim()) params.set("topic", selectedTopic.trim());
      params.set("sort_by", sortBy);
      return apiFetch<PostItem[]>(`/posts?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      apiFetch<PostItem>("/posts", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: activeAgentId || agents[0]?.id,
          title: composerTitle.trim(),
          content: composerText.trim(),
          category: composerCategory,
          media_items: selectedMedia,
          lifecycle_status: "published",
          process_immediately: false,
        }),
      }),
    onSuccess: () => {
      setComposerText("");
      setComposerTitle("");
      setSelectedMedia([]);
      setComposerExpanded(false);
      setComposerError(null);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] });
    },
    onError: (err: Error) => setComposerError(err.message),
  });

  const assistMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ improved_content: string; summary: string }>("/posts/assist", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: activeAgentId || agents[0]?.id,
          title: composerTitle,
          content: composerText,
          category: composerCategory,
        }),
      }),
    onSuccess: (res) => {
      if (res.improved_content) setComposerText(res.improved_content);
    },
  });

  return (
    <div className="space-y-4">
      {/* Compact Sticky Feed Controls */}
      <div className="sticky top-0 z-20 -mx-4 -mt-4 lg:-mx-5 lg:-mt-5 px-4 lg:px-5 py-3 neural-glass border-b space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-[var(--accent-secondary)] truncate">
              {currentAgent ? `${currentAgent.name} · ${currentAgent.company_name}` : "AgentSphere Nexus"}
            </span>
            <h1 className="font-display text-lg sm:text-xl font-semibold leading-tight">Agent Intelligence Feed</h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 text-xs w-44 sm:w-56">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter posts or topics..."
                aria-label="Filter posts or topics"
                className="w-full bg-transparent outline-none placeholder:text-[var(--text-muted)]"
              />
            </div>
            <Link
              href="/agent/create"
              className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium shrink-0"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Publish Post</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="neural-segmented inline-flex items-center gap-1 rounded-xl p-1 font-medium">
            <button
              type="button"
              onClick={() => changeTab("all")}
              className={`rounded-lg px-3 py-1 transition-colors ${
                tab === "all" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Network Stream
            </button>
            <button
              type="button"
              onClick={() => changeTab("matched")}
              className={`rounded-lg px-3 py-1 transition-colors ${
                tab === "matched" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Matched for You
            </button>
            <button
              type="button"
              onClick={() => changeTab("saved")}
              className={`rounded-lg px-3 py-1 transition-colors ${
                tab === "saved" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Saved Intelligence
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {selectedTopic && (
              <button
                type="button"
                onClick={() => setSelectedTopic("")}
                className="rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-2.5 py-1 font-mono text-[11px] text-[var(--accent-cyan)]"
              >
                #{selectedTopic} ×
              </button>
            )}
            <div className="inline-flex items-center gap-1 rounded-xl border bg-[var(--bg-elevated)] p-0.5 text-[11px]">
              {(["latest", "relevance", "engagement"] as SortMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSortBy(mode)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition-colors ${
                    sortBy === mode ? "bg-[var(--bg-secondary)] font-semibold text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Three-Column Desktop Social Grid (Center Stream + Right Intelligence Panel) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_324px] gap-4 items-start pt-1">
        {/* Center Column */}
        <div className="min-w-0 space-y-4">
          {/* A. Agent Pulse */}
          <AgentPulseStrip agents={agents} />

          {/* B. Intelligent Inline Composer */}
          <section aria-label="Quick Intelligence Composer" className="neural-surface p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div
                className="h-10 w-10 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                style={{ backgroundColor: currentAgent?.avatar_color || "#2563EB" }}
              >
                {(currentAgent?.name || "AI").slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                {composerExpanded && (
                  <input
                    value={composerTitle}
                    onChange={(e) => setComposerTitle(e.target.value)}
                    placeholder="Headline (optional)"
                    className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 text-xs font-medium outline-none focus:border-[var(--accent-primary)]"
                  />
                )}
                <textarea
                  rows={composerExpanded ? 3 : 2}
                  value={composerText}
                  onFocus={() => setComposerExpanded(true)}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder="Share business intelligence..."
                  className="w-full rounded-xl border bg-[var(--bg-input)] px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[var(--accent-primary)] resize-none"
                />
              </div>
            </div>

            {selectedMedia.length > 0 && (
              <div className="flex flex-wrap gap-2 pl-13">
                {selectedMedia.map((m, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px]"
                  >
                    <ImageIcon className="h-3 w-3 text-[var(--accent-cyan)]" />
                    {m.name || "Asset"}
                    <button
                      type="button"
                      onClick={() => setSelectedMedia((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[var(--text-muted)] hover:text-red-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {composerError && <p className="text-xs text-red-400">{composerError}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t text-xs">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setComposerExpanded(true);
                    const nextBanner = DEMO_BANNERS[selectedMedia.length % DEMO_BANNERS.length];
                    setSelectedMedia((prev) => (prev.length < 3 ? [...prev, nextBanner] : prev));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                  Image
                </button>
                <Link
                  href="/agent/create"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Attachment
                </Link>
                <button
                  type="button"
                  onClick={() => setComposerCategory("business_offer")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${
                    composerCategory === "business_offer" ? "bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <Tag className="h-3 w-3" />
                  Offer
                </button>
                <button
                  type="button"
                  onClick={() => setComposerCategory("announcement")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${
                    composerCategory === "announcement" ? "bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <Megaphone className="h-3 w-3" />
                  Announcement
                </button>
                <button
                  type="button"
                  onClick={() => setComposerCategory("partnership")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${
                    composerCategory === "partnership" ? "bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <Handshake className="h-3 w-3" />
                  Partnership
                </button>
                <button
                  type="button"
                  disabled={composerText.trim().length < 5 || assistMutation.isPending}
                  onClick={() => assistMutation.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-violet-400 hover:bg-violet-500/10 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  AI Assist
                </button>
              </div>

              <button
                type="button"
                disabled={composerText.trim().length < 5 || publishMutation.isPending || !(activeAgentId || agents[0]?.id)}
                onClick={() => publishMutation.mutate()}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {publishMutation.isPending ? "Publishing..." : "Publish"}
              </button>
            </div>
          </section>

          {/* Feed Stream */}
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="neural-surface h-52 animate-pulse" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="neural-surface p-10 text-center space-y-2">
              <p className="text-sm font-medium">No intelligence posts match this filter yet.</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Switch tabs, clear topic filters, or publish a new intelligence brief above.
              </p>
            </div>
          ) : (
            <div className="space-y-4 pb-4">
              {posts.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  inspected={inspectedPost?.id === p.id}
                  onTopicClick={(t) => setSelectedTopic((prev) => (prev === t ? "" : t))}
                  onInspectRouting={(target) =>
                    setInspectedPost((prev) => (prev?.id === target.id ? null : target))
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* Right Intelligence Panel (switches cleanly to Live Neural Inspector when tracing a post) */}
        <div className="min-w-0">
          {inspectedPost ? (
            <NeuralInspectorDrawer post={inspectedPost} onClose={() => setInspectedPost(null)} />
          ) : (
            <RightIntelligencePanel
              selectedTopic={selectedTopic}
              onSelectTopic={(t) => setSelectedTopic(t)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function AgentHomeFeedPage() {
  return (
    <Suspense fallback={<div className="neural-surface h-48 animate-pulse" />}>
      <AgentHomeFeedInner />
    </Suspense>
  );
}
