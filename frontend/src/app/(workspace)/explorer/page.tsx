"use client";

import React, { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Compass, FlaskConical, Play } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { DecisionBadge } from "@/components/ui/Badges";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { PostItem, RoutingDecisionItem } from "@/types/api";

const NeuralRoutingExplorer = dynamic(
  () => import("@/components/explorer/NeuralRoutingExplorer").then((m) => m.NeuralRoutingExplorer),
  { loading: () => <div className="neural-surface h-96 animate-pulse" /> }
);

interface SimResult {
  extracted_topics: string[];
  expanded_topics: string[];
  candidates: {
    candidate_agent_id: string;
    candidate_agent_name: string;
    semantic_score: number;
    subscription_score: number;
    relationship_score: number;
    feedback_score: number;
    final_score: number;
    decision: "selected" | "rejected" | "excluded";
    explanation: string;
  }[];
}

function ExplorerContent() {
  const searchParams = useSearchParams();
  const initialPostId = searchParams.get("postId");
  const { agents, activeAgentId } = useActiveAgent();

  const [mode, setMode] = useState<"recorded" | "simulate">("recorded");
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostId);

  // Simulation Lab state
  const [simAuthorId, setSimAuthorId] = useState(activeAgentId || agents[0]?.id || "");
  const [simText, setSimText] = useState("5% off all deliveries on Diwali.");
  const [simThreshold, setSimThreshold] = useState(0.45);

  const { data: posts = [] } = useQuery({
    queryKey: ["posts", "explorer"],
    queryFn: () => apiFetch<PostItem[]>("/posts?limit=25"),
  });

  const activePost = posts.find((p) => p.id === selectedPostId) || posts[0] || null;

  const { data: decisions = [], isLoading } = useQuery({
    queryKey: ["routing", activePost?.id],
    queryFn: () => apiFetch<RoutingDecisionItem[]>(`/relevance/posts/${activePost!.id}/decisions`),
    enabled: Boolean(activePost?.id) && mode === "recorded",
  });

  const simMutation = useMutation({
    mutationFn: () =>
      apiFetch<SimResult>("/relevance/simulate", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: simAuthorId || activeAgentId || agents[0]?.id,
          content: simText,
          override_threshold: simThreshold,
        }),
      }),
  });

  return (
    <div className="space-y-4">
      <div className="neural-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold">Neural Routing Explorer</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Inspect semantic vector matching, selected vs. rejected candidate agents, and run dry-run routing simulations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="neural-segmented inline-flex gap-1 rounded-xl p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode("recorded")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                mode === "recorded" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Recorded Graph
            </button>
            <button
              type="button"
              onClick={() => setMode("simulate")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                mode === "simulate" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Simulation Lab
            </button>
          </div>
          {mode === "recorded" && (
            <GlassSelect
              ariaLabel="Select post to inspect"
              value={activePost?.id || ""}
              onChange={setSelectedPostId}
              className="max-w-md w-full sm:w-80"
              options={posts.map((p) => ({
                value: p.id,
                label: `${p.author_name || "Agent"}: ${p.title || p.content.slice(0, 48)}`,
                sublabel: `${p.selected_recipients_count} matched · ${p.comments.length} responses`,
                dotColor: p.author_avatar_color,
              }))}
            />
          )}
        </div>
      </div>

      {mode === "recorded" ? (
        !activePost ? (
          <div className="neural-surface p-10 text-center text-sm text-[var(--text-secondary)]">
            No posts available to inspect yet. Publish a post in the Agent Workspace first.
          </div>
        ) : isLoading ? (
          <div className="neural-surface h-96 animate-pulse" />
        ) : (
          <NeuralRoutingExplorer post={activePost} decisions={decisions} />
        )
      ) : (
        <div className="neural-surface p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium mb-1">Publishing Agent</label>
              <GlassSelect
                ariaLabel="Simulation Author"
                value={simAuthorId || activeAgentId || agents[0]?.id || ""}
                onChange={setSimAuthorId}
                options={agents.map((a) => ({ value: a.id, label: a.name, sublabel: a.company_name, dotColor: a.avatar_color }))}
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block font-medium mb-1">Sample Post Content (Dry Run Only)</label>
              <input
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 max-w-md">
              <span className="whitespace-nowrap">Threshold: <strong>{(simThreshold * 100).toFixed(0)}%</strong></span>
              <input
                type="range"
                min="0.15"
                max="0.90"
                step="0.01"
                value={simThreshold}
                onChange={(e) => setSimThreshold(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <button
              type="button"
              disabled={simMutation.isPending || simText.trim().length < 5}
              onClick={() => simMutation.mutate()}
              className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {simMutation.isPending ? "Simulating..." : "Run Simulation"}
            </button>
          </div>

          {simMutation.data && (
            <div className="overflow-x-auto border rounded-xl">
              <table className="w-full text-left">
                <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="p-2.5">Candidate</th>
                    <th className="p-2.5">Decision</th>
                    <th className="p-2.5">Final</th>
                    <th className="p-2.5">Semantic</th>
                    <th className="p-2.5">Sub</th>
                    <th className="p-2.5">Rel</th>
                    <th className="p-2.5">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {simMutation.data.candidates.map((c) => (
                    <tr key={c.candidate_agent_id}>
                      <td className="p-2.5 font-medium">{c.candidate_agent_name}</td>
                      <td className="p-2.5"><DecisionBadge decision={c.decision} /></td>
                      <td className="p-2.5 font-mono font-semibold">{c.final_score.toFixed(3)}</td>
                      <td className="p-2.5 font-mono">{c.semantic_score.toFixed(2)}</td>
                      <td className="p-2.5 font-mono">{c.subscription_score.toFixed(2)}</td>
                      <td className="p-2.5 font-mono">{c.relationship_score.toFixed(2)}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">{c.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ExplorerPage() {
  return (
    <Suspense fallback={<div className="neural-surface h-96 animate-pulse" />}>
      <ExplorerContent />
    </Suspense>
  );
}
