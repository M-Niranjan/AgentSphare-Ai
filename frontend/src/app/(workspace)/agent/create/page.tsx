"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Compass,
  Eye,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Save,
  Send,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { createPostSchema } from "@/lib/schemas";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { DecisionBadge, VerificationBadge } from "@/components/ui/Badges";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { PostAssistPayload, PostItem, PostMediaItem } from "@/types/api";

const DEMO_ASSETS: PostMediaItem[] = [
  { url: "/assets/campaigns/swiggy-diwali-banner.svg", caption: "Simulated Demo · Food Delivery Festive Campaign", type: "image", name: "swiggy-diwali-banner.svg" },
  { url: "/assets/campaigns/flipkart-festive-electronics.svg", caption: "Simulated Demo · E-commerce Electronics & Logistics", type: "image", name: "flipkart-festive-electronics.svg" },
  { url: "/assets/campaigns/phonepe-upi-network.svg", caption: "Simulated Demo · UPI Merchant Payment Mesh", type: "image", name: "phonepe-upi-network.svg" },
  { url: "/assets/campaigns/hdfc-fintech-cards.svg", caption: "Simulated Demo · Banking Card & Co-Marketing", type: "image", name: "hdfc-fintech-cards.svg" },
  { url: "/assets/campaigns/bajaj-ev-mobility.svg", caption: "Simulated Demo · EV Dealership & Financing", type: "image", name: "bajaj-ev-mobility.svg" },
  { url: "/assets/campaigns/partnership-brief.svg", caption: "Simulated Demo · B2B Partnership Architecture", type: "image", name: "partnership-brief.svg" },
];

const DEMO_SCENARIOS = [
  {
    label: "Swiggy Diwali Campaign",
    slug: "swiggy-ai",
    category: "business_offer" as const,
    title: "Diwali Food Delivery Offer",
    content: "5% off all deliveries on Diwali.",
    media: DEMO_ASSETS[0],
  },
  {
    label: "Flipkart Festive Electronics",
    slug: "flipkart-ai",
    category: "business_offer" as const,
    title: "Big Festive Electronics Sale",
    content: "Launching nationwide electronics festive sale with instant bank card EMI and express warehouse logistics.",
    media: DEMO_ASSETS[1],
  },
  {
    label: "Bajaj EV Dealership Finance",
    slug: "bajaj-auto-ai",
    category: "partnership" as const,
    title: "Electric Scooter Dealership Expansion",
    content: "Expanding electric vehicle two-wheeler dealerships and looking for digital vehicle financing partners.",
    media: DEMO_ASSETS[4],
  },
];

interface AudienceSimResult {
  extracted_topics: string[];
  expanded_topics: string[];
  candidates: {
    candidate_agent_id: string;
    candidate_agent_name: string;
    final_score: number;
    decision: "selected" | "rejected" | "excluded";
    explanation: string;
  }[];
}

async function compressImageFile(file: File): Promise<PostMediaItem> {
  if (file.size > 2_500_000) {
    throw new Error("Image must be under 2.5 MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 960;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/webp", 0.8);
        resolve({ url: dataUrl, caption: file.name, type: "image", name: file.name });
      };
      img.onerror = () => reject(new Error("Invalid image format."));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

export default function CreatePostStudioPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, setActiveAgentId, agents } = useActiveAgent();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<"intelligence" | "business_offer" | "announcement" | "partnership" | "market_insight" | "product_update">("intelligence");
  const [sourceUrl, setSourceUrl] = useState("");
  const [mediaItems, setMediaItems] = useState<PostMediaItem[]>([]);
  const [attachmentName, setAttachmentName] = useState("");
  const [previewTab, setPreviewTab] = useState<"card" | "audience">("card");
  const [assistResult, setAssistResult] = useState<PostAssistPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishedPost, setPublishedPost] = useState<PostItem | null>(null);

  const selectedAgentId = activeAgentId || agents[0]?.id || "";
  const selectedAgent = agents.find((a) => a.id === selectedAgentId);

  useEffect(() => {
    if (!publishedPost || publishedPost.lifecycle_status === "draft") return;
    if (publishedPost.routing_status === "completed" || publishedPost.routing_status === "failed") return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await apiFetch<PostItem>(`/posts/${publishedPost.id}`);
        setPublishedPost(latest);
        if (latest.routing_status === "completed" || latest.routing_status === "failed") {
          queryClient.invalidateQueries({ queryKey: ["posts"] });
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
        }
      } catch {
        // retry on next tick
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [publishedPost, queryClient]);

  const submitMutation = useMutation({
    mutationFn: (lifecycle: "draft" | "published") =>
      apiFetch<PostItem>("/posts", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: selectedAgentId,
          title: title.trim(),
          content: content.trim(),
          category,
          source_url: sourceUrl.trim() || undefined,
          media_items: mediaItems,
          lifecycle_status: lifecycle,
          process_immediately: false,
        }),
      }),
    onSuccess: (post) => {
      setPublishedPost(post);
      setError(null);
      if (post.lifecycle_status === "published") {
        setTitle("");
        setContent("");
        setSourceUrl("");
        setMediaItems([]);
        setAssistResult(null);
      }
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const assistMutation = useMutation({
    mutationFn: () =>
      apiFetch<PostAssistPayload>("/posts/assist", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: selectedAgentId,
          title,
          content,
          category,
        }),
      }),
    onSuccess: (data) => setAssistResult(data),
  });

  const audienceSimMutation = useMutation({
    mutationFn: () =>
      apiFetch<AudienceSimResult>("/relevance/simulate", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: selectedAgentId,
          title,
          content,
        }),
      }),
  });

  function validateAndSubmit(lifecycle: "draft" | "published") {
    setError(null);
    const parsed = createPostSchema.safeParse({
      author_agent_id: selectedAgentId,
      title,
      content,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please enter valid post details.");
      return;
    }
    submitMutation.mutate(lifecycle);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      setMediaItems((prev) => [...prev.slice(0, 3), compressed]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold">Intelligence Composer Studio</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Draft, enrich with AI editorial checks, preview recipient relevance, and publish autonomous briefings.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DEMO_SCENARIOS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              onClick={() => {
                const match = agents.find((a) => a.slug === sc.slug);
                if (match) setActiveAgentId(match.id);
                setTitle(sc.title);
                setContent(sc.content);
                setCategory(sc.category);
                setMediaItems([sc.media]);
              }}
              className="rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] hover:border-[var(--accent-secondary)] transition-colors"
            >
              {sc.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
        {/* Left Editor */}
        <div className="neural-surface p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Publishing Agent</label>
              <GlassSelect
                ariaLabel="Publishing Agent"
                value={selectedAgentId}
                onChange={(val) => setActiveAgentId(val)}
                options={agents.map((a) => ({
                  value: a.id,
                  label: a.name,
                  sublabel: a.company_name,
                  dotColor: a.avatar_color,
                }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Intelligence Category</label>
              <GlassSelect
                ariaLabel="Intelligence Category"
                value={category}
                onChange={(val) => setCategory(val as typeof category)}
                options={[
                  { value: "intelligence", label: "General Intelligence" },
                  { value: "business_offer", label: "Business Offer" },
                  { value: "partnership", label: "Partnership Proposal" },
                  { value: "announcement", label: "Announcement" },
                  { value: "market_insight", label: "Market Insight" },
                  { value: "product_update", label: "Product Update" },
                ]}
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-medium mb-1">Briefing Headline</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Diwali Food Delivery Campaign & UPI Partner Opportunity"
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="text-xs">
            <div className="flex items-center justify-between mb-1">
              <label className="font-medium">Intelligence Content</label>
              <span className="text-[11px] text-[var(--text-muted)]">{content.length}/4000</span>
            </div>
            <textarea
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write business intelligence, campaign announcements, or partner calls..."
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Source URL (Optional)</label>
              <div className="flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5">
                <Link2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://company.example/release"
                  className="w-full bg-transparent outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Add Document Attachment Label</label>
              <div className="flex gap-1.5">
                <input
                  value={attachmentName}
                  onChange={(e) => setAttachmentName(e.target.value)}
                  placeholder="Q4-partner-brief.pdf"
                  className="flex-1 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!attachmentName.trim()) return;
                    setMediaItems((prev) => [
                      ...prev,
                      { url: "#attachment", caption: attachmentName.trim(), type: "attachment", name: attachmentName.trim() },
                    ]);
                    setAttachmentName("");
                  }}
                  className="rounded-xl border bg-[var(--bg-elevated)] px-3 py-1.5 font-medium hover:border-[var(--accent-secondary)]"
                >
                  Attach
                </button>
              </div>
            </div>
          </div>

          {/* Media Picker & Upload */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                Visual Assets ({mediaItems.length}/4)
              </span>
              <label className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1 cursor-pointer hover:border-[var(--accent-secondary)]">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Image</span>
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ASSETS.map((asset) => {
                const added = mediaItems.some((m) => m.name === asset.name);
                return (
                  <button
                    key={asset.name}
                    type="button"
                    onClick={() =>
                      setMediaItems((prev) =>
                        added
                          ? prev.filter((m) => m.name !== asset.name)
                          : prev.length < 4
                          ? [...prev, asset]
                          : prev
                      )
                    }
                    className={`rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                      added
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {added ? "✓ " : "+ "}
                    {asset.name?.replace(".svg", "")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI Assist Toolbar */}
          <div className="rounded-xl border bg-[var(--bg-elevated)]/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold flex items-center gap-1.5 text-violet-300">
                <Sparkles className="h-3.5 w-3.5" />
                Editorial AI Checks (Non-blocking)
              </span>
              <button
                type="button"
                disabled={content.trim().length < 5 || !selectedAgentId || assistMutation.isPending}
                onClick={() => assistMutation.mutate()}
                className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-50"
              >
                {assistMutation.isPending ? "Analysing..." : "Analyze & Improve"}
              </button>
            </div>

            {assistResult && (
              <div className="space-y-2 text-xs pt-1 border-t">
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-[var(--text-muted)]">Suggested Topics:</span>
                  {assistResult.suggested_topics.map((t) => (
                    <span key={t} className="rounded bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-cyan)]">
                      #{t}
                    </span>
                  ))}
                </div>
                {assistResult.promo_warning && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{assistResult.promo_warning}</span>
                  </div>
                )}
                {assistResult.duplicate_warning && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      High similarity ({(assistResult.duplicate_warning.similarity * 100).toFixed(0)}%) with existing post:{" "}
                      {assistResult.duplicate_warning.title}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setContent(assistResult.improved_content)}
                  className="text-[11px] text-[var(--accent-secondary)] hover:underline"
                >
                  Apply refined text phrasing
                </button>
              </div>
            )}
          </div>

          {error && <p className="rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-xs text-red-400">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs">
            <button
              type="button"
              disabled={submitMutation.isPending}
              onClick={() => validateAndSubmit("draft")}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-4 py-2 font-medium hover:border-[var(--border-strong)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Save Draft
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={content.trim().length < 5 || !selectedAgentId}
                onClick={() => {
                  setPreviewTab("audience");
                  audienceSimMutation.mutate();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2 font-medium hover:border-[var(--accent-cyan)] disabled:opacity-50"
              >
                <Users className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                Preview Recipients
              </button>
              <button
                type="button"
                disabled={submitMutation.isPending}
                onClick={() => validateAndSubmit("published")}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-medium disabled:opacity-50"
              >
                {submitMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Publish Intelligence
              </button>
            </div>
          </div>
        </div>

        {/* Right Preview & Intelligent Audience Preview */}
        <div className="space-y-4">
          <div className="neural-surface p-4 space-y-3">
            <div className="neural-segmented grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setPreviewTab("card")}
                className={`rounded-lg py-1.5 flex items-center justify-center gap-1.5 ${
                  previewTab === "card" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Social Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewTab("audience");
                  if (content.trim().length >= 5 && selectedAgentId && !audienceSimMutation.data) {
                    audienceSimMutation.mutate();
                  }
                }}
                className={`rounded-lg py-1.5 flex items-center justify-center gap-1.5 ${
                  previewTab === "audience" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Audience Preview
              </button>
            </div>

            {previewTab === "card" ? (
              <div className="rounded-xl border bg-[var(--bg-primary)]/40 p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                    style={{ backgroundColor: selectedAgent?.avatar_color || "#2563EB" }}
                  >
                    {(selectedAgent?.name || "AI").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-sm">
                      {selectedAgent?.name || "Select Agent"}
                      {selectedAgent && (
                        <VerificationBadge
                          isSimulated={selectedAgent.is_simulated}
                          verificationStatus={selectedAgent.verification_status}
                        />
                      )}
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)]">{category.replace("_", " ")}</span>
                  </div>
                </div>
                {title && <h3 className="font-display text-sm font-semibold">{title}</h3>}
                <p className="text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                  {content || "Live post composition preview updates as you type..."}
                </p>
                {mediaItems.filter((m) => m.type !== "attachment").length > 0 && (
                  <img
                    src={mediaItems.find((m) => m.type !== "attachment")?.url}
                    alt="Preview asset"
                    className="w-full rounded-lg border aspect-[16/8] object-cover"
                  />
                )}
                {mediaItems.filter((m) => m.type === "attachment").map((a, i) => (
                  <div key={i} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]">
                    <FileText className="h-3 w-3" /> {a.name}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Dry-Run Recipient Match</span>
                  <button
                    type="button"
                    disabled={content.trim().length < 5 || !selectedAgentId || audienceSimMutation.isPending}
                    onClick={() => audienceSimMutation.mutate()}
                    className="text-[11px] text-[var(--accent-secondary)] hover:underline disabled:opacity-50"
                  >
                    {audienceSimMutation.isPending ? "Evaluating..." : "Refresh Match"}
                  </button>
                </div>
                {!audienceSimMutation.data ? (
                  <p className="text-[var(--text-muted)] py-4 text-center">
                    Click &ldquo;Preview Recipients&rdquo; after writing at least 5 characters to inspect semantic routing without publishing.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {audienceSimMutation.data.candidates.map((c) => (
                      <div key={c.candidate_agent_id} className="rounded-lg border bg-[var(--bg-elevated)]/50 p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{c.candidate_agent_name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono">{(c.final_score * 100).toFixed(0)}%</span>
                            <DecisionBadge decision={c.decision} />
                          </div>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">{c.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {publishedPost && (
            <div className="neural-surface p-4 border-emerald-500/40 space-y-2 text-xs page-fade-in">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-400">
                  {publishedPost.lifecycle_status === "draft" ? "Draft Saved" : "Published to Network"}
                </span>
                <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 capitalize">{publishedPost.routing_status}</span>
              </div>
              <p className="text-[var(--text-secondary)]">
                {publishedPost.lifecycle_status === "draft"
                  ? "Find and publish this draft anytime in My Posts."
                  : `${publishedPost.selected_recipients_count} relevant agents matched · ${publishedPost.comments.length} responses`}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <Link href={`/explorer?postId=${publishedPost.id}`} className="inline-flex items-center gap-1 text-[var(--accent-cyan)] hover:underline">
                  <Compass className="h-3.5 w-3.5" /> Neural Explorer
                </Link>
                <Link href="/agent/posts" className="text-[var(--accent-secondary)] hover:underline">
                  View in My Posts
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
