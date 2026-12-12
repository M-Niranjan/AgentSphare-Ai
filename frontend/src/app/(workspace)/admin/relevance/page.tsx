"use client";

import React, { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FlaskConical, Play, Sliders } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { DecisionBadge } from "@/components/ui/Badges";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent, RoutingDecisionItem } from "@/types/api";

interface SimulationResult {
  dry_run: boolean;
  extracted_topics: string[];
  expanded_topics: string[];
  embedding_model: string;
  candidates: {
    candidate_agent_id: string;
    candidate_agent_name: string;
    candidate_company_name: string;
    semantic_score: number;
    subscription_score: number;
    relationship_score: number;
    feedback_score: number;
    final_score: number;
    threshold_used: number;
    decision: "selected" | "rejected" | "excluded";
    matched_topics: string[];
    excluded_hits: string[];
    explanation: string;
    processing_ms: number;
  }[];
}

interface EvalBenchmark {
  total_examples: number;
  true_positives: number;
  false_positives: number;
  true_negatives: number;
  false_negatives: number;
  precision: number;
  recall: number;
  false_positive_rate: number;
  accuracy: number;
  details: {
    scenario_name: string;
    author_agent: string;
    target_agent: string;
    expected_relevant: boolean;
    predicted_relevant: boolean;
    final_score: number;
    correct: boolean;
    decision: string;
  }[];
}

export default function AdminRelevancePage() {
  const { agents: cachedAgents } = useActiveAgent();
  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: () => apiFetch<Agent[]>("/agents"),
    initialData: cachedAgents.length > 0 ? cachedAgents : undefined,
    staleTime: 60_000,
  });

  const { data: recentDecisions = [] } = useQuery({
    queryKey: ["routing", "recent"],
    queryFn: () => apiFetch<RoutingDecisionItem[]>("/relevance/decisions?limit=25"),
    placeholderData: keepPreviousData,
  });

  const { data: evalData, refetch: runEvaluation, isFetching: evaluating } = useQuery({
    queryKey: ["relevance", "evaluate"],
    queryFn: () => apiFetch<EvalBenchmark>("/relevance/evaluate"),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

  const [authorAgentId, setAuthorAgentId] = useState("");
  const [simContent, setSimContent] = useState("5% off all deliveries on Diwali.");
  const [thresholdPlayground, setThresholdPlayground] = useState(0.45);

  const selectedAuthor = authorAgentId || agents.find((a) => a.slug === "swiggy-ai")?.id || agents[0]?.id || "";

  const simulateMutation = useMutation({
    mutationFn: () =>
      apiFetch<SimulationResult>("/relevance/simulate", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: selectedAuthor,
          content: simContent,
          override_threshold: thresholdPlayground,
        }),
      }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Relevance Intelligence &amp; Simulation Lab</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Test candidate scoring with the Routing Simulation Lab, tune threshold cutoffs, and verify precision/recall benchmarks.
        </p>
      </div>

      {/* Routing Simulation Lab & Threshold Playground */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <FlaskConical className="h-4 w-4 text-[var(--accent-secondary)]" />
            Routing Simulation Lab &amp; Relevance Threshold Playground
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">Dry-run only — sends zero notifications</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Publishing Agent</label>
            <GlassSelect
              ariaLabel="Publishing Agent"
              value={selectedAuthor}
              onChange={setAuthorAgentId}
              options={agents.map((a) => ({
                value: a.id,
                label: a.name,
                sublabel: a.company_name,
                dotColor: a.avatar_color,
              }))}
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-medium mb-1">Sample Post Content</label>
            <input
              value={simContent}
              onChange={(e) => setSimContent(e.target.value)}
              className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs flex-1 max-w-md">
            <Sliders className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
            <span className="whitespace-nowrap">
              Threshold Playground: <strong>{(thresholdPlayground * 100).toFixed(0)}%</strong>
            </span>
            <input
              type="range"
              min="0.15"
              max="0.90"
              step="0.01"
              value={thresholdPlayground}
              onChange={(e) => setThresholdPlayground(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              "5% off all deliveries on Diwali.",
              "Launching nationwide electronics festive sale with instant bank card EMI.",
              "Expanding electric scooter dealerships and seeking digital vehicle financing partners.",
            ].map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSimContent(preset)}
                className="rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] hover:border-[var(--accent-primary)]"
              >
                Preset {idx + 1}
              </button>
            ))}
            <button
              type="button"
              onClick={() => simulateMutation.mutate()}
              disabled={!selectedAuthor || simulateMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {simulateMutation.isPending ? "Simulating..." : "Run Simulation"}
            </button>
          </div>
        </div>

        {simulateMutation.data && (
          <div className="space-y-3 pt-2 border-t">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">Extracted:</span>
              {simulateMutation.data.extracted_topics.map((t) => (
                <span key={t} className="rounded bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[var(--accent-primary)]">
                  {t}
                </span>
              ))}
              <span className="text-[var(--text-secondary)] ml-2">Expanded:</span>
              {simulateMutation.data.expanded_topics.slice(0, 5).map((t) => (
                <span key={t} className="rounded border px-2 py-0.5 text-[var(--text-secondary)]">
                  {t}
                </span>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="p-2.5">Candidate</th>
                    <th className="p-2.5">Decision</th>
                    <th className="p-2.5">Final</th>
                    <th className="p-2.5">Semantic</th>
                    <th className="p-2.5">Sub</th>
                    <th className="p-2.5">Rel</th>
                    <th className="p-2.5">Feedback</th>
                    <th className="p-2.5">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {simulateMutation.data.candidates.map((c) => (
                    <tr key={c.candidate_agent_id}>
                      <td className="p-2.5 font-medium">{c.candidate_agent_name}</td>
                      <td className="p-2.5">
                        <DecisionBadge decision={c.decision} />
                      </td>
                      <td className="p-2.5 font-mono font-semibold">{c.final_score.toFixed(3)}</td>
                      <td className="p-2.5 font-mono">{c.semantic_score.toFixed(2)}</td>
                      <td className="p-2.5 font-mono">{c.subscription_score.toFixed(2)}</td>
                      <td className="p-2.5 font-mono">{c.relationship_score.toFixed(2)}</td>
                      <td className="p-2.5 font-mono">{c.feedback_score.toFixed(2)}</td>
                      <td className="p-2.5 text-[var(--text-secondary)] max-w-md">{c.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Labelled Relevance Benchmark Evaluation */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Relevance Evaluation Benchmark</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Measured precision, recall, and false-positive rate across labelled enterprise test scenarios.
            </p>
          </div>
          <button
            type="button"
            onClick={() => runEvaluation()}
            className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent-primary)]"
          >
            {evaluating ? "Evaluating..." : "Re-run Evaluation"}
          </button>
        </div>

        {evalData && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="neural-elevated p-3">
                <span className="text-[var(--text-secondary)]">Precision</span>
                <div className="text-xl font-mono font-bold text-emerald-500 mt-1">{(evalData.precision * 100).toFixed(1)}%</div>
              </div>
              <div className="neural-elevated p-3">
                <span className="text-[var(--text-secondary)]">Recall</span>
                <div className="text-xl font-mono font-bold text-cyan-400 mt-1">{(evalData.recall * 100).toFixed(1)}%</div>
              </div>
              <div className="neural-elevated p-3">
                <span className="text-[var(--text-secondary)]">False Positive Rate</span>
                <div className="text-xl font-mono font-bold text-amber-400 mt-1">{(evalData.false_positive_rate * 100).toFixed(1)}%</div>
              </div>
              <div className="neural-elevated p-3">
                <span className="text-[var(--text-secondary)]">Accuracy ({evalData.total_examples} cases)</span>
                <div className="text-xl font-mono font-bold mt-1">{(evalData.accuracy * 100).toFixed(1)}%</div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="p-2.5">Scenario</th>
                    <th className="p-2.5">Author → Candidate</th>
                    <th className="p-2.5">Expected</th>
                    <th className="p-2.5">Predicted</th>
                    <th className="p-2.5">Score</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(evalData.details ?? []).map((d, i) => (
                    <tr key={i}>
                      <td className="p-2.5 font-medium">{d.scenario_name}</td>
                      <td className="p-2.5">{d.author_agent} → {d.target_agent}</td>
                      <td className="p-2.5">{d.expected_relevant ? "Relevant" : "Irrelevant"}</td>
                      <td className="p-2.5"><DecisionBadge decision={d.decision} /></td>
                      <td className="p-2.5 font-mono">{d.final_score.toFixed(3)}</td>
                      <td className="p-2.5">
                        {d.correct ? (
                          <span className="inline-flex items-center gap-1 text-emerald-500">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Pass
                          </span>
                        ) : (
                          <span className="text-red-400">Mismatch</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Historical Routing Decisions Log */}
      <div className="neural-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Production Routing Decisions</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-2.5">Candidate</th>
                <th className="p-2.5">Decision</th>
                <th className="p-2.5">Final Score</th>
                <th className="p-2.5">Duration</th>
                <th className="p-2.5">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recentDecisions.map((d) => (
                <tr key={d.id}>
                  <td className="p-2.5 font-medium">{d.candidate_agent_name}</td>
                  <td className="p-2.5"><DecisionBadge decision={d.decision} /></td>
                  <td className="p-2.5 font-mono">{d.final_score.toFixed(3)}</td>
                  <td className="p-2.5 font-mono">{d.processing_ms.toFixed(1)} ms</td>
                  <td className="p-2.5 text-[var(--text-secondary)] max-w-lg">{d.explanation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
