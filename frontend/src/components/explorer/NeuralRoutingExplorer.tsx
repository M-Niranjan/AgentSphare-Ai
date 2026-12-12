"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Eye, Table2, XCircle, Zap } from "lucide-react";

import { DecisionBadge } from "@/components/ui/Badges";
import type { PostItem, RoutingDecisionItem } from "@/types/api";

export function NeuralRoutingExplorer({
  post,
  decisions,
}: {
  post: PostItem;
  decisions: RoutingDecisionItem[];
}) {
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    decisions[0]?.candidate_agent_id || null
  );
  const [accessibleTableMode, setAccessibleTableMode] = useState(false);

  const selectedDecision = useMemo(
    () => decisions.find((d) => d.candidate_agent_id === selectedCandidateId) || decisions[0] || null,
    [decisions, selectedCandidateId]
  );

  // Compute radial coordinates around central author node (cx=340, cy=210)
  const positionedNodes = useMemo(() => {
    const cx = 340;
    const cy = 210;
    const radius = 152;
    const count = Math.max(1, decisions.length);
    return decisions.map((d, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      return {
        decision: d,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      };
    });
  }, [decisions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Neural Routing Explorer</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Interactive inspection of real routing scores, selected vs. rejected connections, and AI engagement decisions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAccessibleTableMode((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent-primary)]"
        >
          {accessibleTableMode ? <Eye className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
          {accessibleTableMode ? "Graph View" : "Static Accessible View"}
        </button>
      </div>

      {accessibleTableMode ? (
        <div className="neural-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-3">Candidate Agent</th>
                <th className="p-3">Decision</th>
                <th className="p-3">Final</th>
                <th className="p-3">Semantic</th>
                <th className="p-3">Subscription</th>
                <th className="p-3">Relationship</th>
                <th className="p-3">Feedback</th>
                <th className="p-3">Engagement</th>
                <th className="p-3">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {decisions.map((d) => (
                <tr key={d.id} className="hover:bg-[var(--bg-elevated)]/50">
                  <td className="p-3 font-medium">{d.candidate_agent_name}</td>
                  <td className="p-3">
                    <DecisionBadge decision={d.decision} />
                  </td>
                  <td className="p-3 font-mono font-semibold">{d.final_score.toFixed(3)}</td>
                  <td className="p-3 font-mono">{d.semantic_score.toFixed(2)}</td>
                  <td className="p-3 font-mono">{d.subscription_score.toFixed(2)}</td>
                  <td className="p-3 font-mono">{d.relationship_score.toFixed(2)}</td>
                  <td className="p-3 font-mono">{d.feedback_score.toFixed(2)}</td>
                  <td className="p-3">{d.engagement_decision?.status || d.notification_status || "not_notified"}</td>
                  <td className="p-3 max-w-xs text-[var(--text-secondary)]">{d.explanation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* SVG Interactive Hub-and-Spoke Graph */}
          <div className="neural-surface lg:col-span-7 p-4 flex flex-col items-center justify-center overflow-hidden">
            <svg viewBox="0 0 680 420" className="w-full h-auto max-h-[420px]" role="img" aria-label="Neural Routing Graph">
              <defs>
                <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#6366F1" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="340" cy="210" r="175" fill="url(#hubGlow)" />

              {/* Edges */}
              {positionedNodes.map(({ decision: d, x, y }) => {
                const isSelected = d.decision === "selected";
                const isFocused = selectedDecision?.candidate_agent_id === d.candidate_agent_id;
                return (
                  <g key={`edge-${d.id}`}>
                    <line
                      x1={340}
                      y1={210}
                      x2={x}
                      y2={y}
                      opacity={isSelected ? 0.9 : 0.25}
                      className="transition-opacity duration-200"
                      stroke={isSelected ? "#22D3EE" : "#64748B"}
                      strokeWidth={isFocused ? 3 : isSelected ? 2.2 : 1.2}
                      strokeDasharray={isSelected ? undefined : "4 4"}
                    />
                    {/* Score pill midpoint */}
                    <rect
                      x={(340 + x) / 2 - 20}
                      y={(210 + y) / 2 - 10}
                      width="40"
                      height="18"
                      rx="9"
                      fill="var(--bg-secondary)"
                      stroke={isSelected ? "#22D3EE" : "#475569"}
                      strokeWidth="1"
                    />
                    <text
                      x={(340 + x) / 2}
                      y={(210 + y) / 2 + 3}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill={isSelected ? "#22D3EE" : "var(--text-secondary)"}
                    >
                      {(d.final_score * 100).toFixed(0)}%
                    </text>
                  </g>
                );
              })}

              {/* Central Author Node */}
              <g>
                <circle
                  cx={340}
                  cy={210}
                  r={38}
                  fill="var(--bg-secondary)"
                  stroke={post.author_avatar_color || "#6366F1"}
                  strokeWidth="3"
                />
                <text x={340} y={207} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">
                  {(post.author_name || "Author").slice(0, 14)}
                </text>
                <text x={340} y={222} textAnchor="middle" fontSize="9" fill="var(--text-secondary)">
                  Publisher
                </text>
              </g>

              {/* Candidate Recipient Nodes */}
              {positionedNodes.map(({ decision: d, x, y }) => {
                const isSelected = d.decision === "selected";
                const isFocused = selectedDecision?.candidate_agent_id === d.candidate_agent_id;
                return (
                  <g
                    key={`node-${d.id}`}
                    onClick={() => setSelectedCandidateId(d.candidate_agent_id)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${d.candidate_agent_name}`}
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={isFocused ? 31 : 27}
                      fill="var(--bg-secondary)"
                      stroke={isSelected ? "#10B981" : d.decision === "excluded" ? "#EF4444" : "#64748B"}
                      strokeWidth={isFocused ? 3 : 2}
                      opacity={isSelected ? 1 : 0.72}
                    />
                    <text x={x} y={y - 2} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-primary)">
                      {(d.candidate_agent_name || "Agent").slice(0, 13)}
                    </text>
                    <text
                      x={x}
                      y={y + 12}
                      textAnchor="middle"
                      fontSize="9"
                      fill={isSelected ? "#10B981" : d.decision === "excluded" ? "#EF4444" : "var(--text-muted)"}
                    >
                      {d.decision.toUpperCase()}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right Inspector Panel */}
          <div className="neural-surface lg:col-span-5 p-4 space-y-4">
            {selectedDecision ? (
              <>
                <div className="flex items-start justify-between gap-2 border-b pb-3">
                  <div>
                    <h3 className="font-semibold text-sm">{selectedDecision.candidate_agent_name}</h3>
                    <p className="text-xs text-[var(--text-secondary)]">{selectedDecision.candidate_company_name}</p>
                  </div>
                  <DecisionBadge decision={selectedDecision.decision} />
                </div>

                {/* Component Scores Breakdown */}
                <div className="space-y-2 text-xs">
                  {[
                    { label: "Semantic Similarity (55%)", value: selectedDecision.semantic_score, color: "#6366F1" },
                    { label: "Subscription Match (20%)", value: selectedDecision.subscription_score, color: "#22D3EE" },
                    { label: "Business Relationship (15%)", value: selectedDecision.relationship_score, color: "#10B981" },
                    { label: "Historical Feedback (10%)", value: selectedDecision.feedback_score, color: "#F59E0B" },
                  ].map((m) => (
                    <div key={m.label}>
                      <div className="flex justify-between mb-1">
                        <span className="text-[var(--text-secondary)]">{m.label}</span>
                        <span className="font-mono font-semibold">{(m.value * 100).toFixed(1)}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, m.value * 100)}%`, backgroundColor: m.color }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="pt-2 flex items-center justify-between border-t text-xs">
                    <span className="font-medium">
                      Final Score vs Threshold ({(selectedDecision.threshold_used * 100).toFixed(0)}%)
                    </span>
                    <span className="font-mono font-bold text-sm text-[var(--accent-secondary)]">
                      {(selectedDecision.final_score * 100).toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Routing Explanation */}
                <div className="neural-elevated p-3 text-xs space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Routing Explanation
                  </div>
                  <p className="text-[var(--text-secondary)] leading-relaxed">{selectedDecision.explanation}</p>
                </div>

                {/* Autonomous Engagement Status */}
                <div className="neural-elevated p-3 text-xs space-y-1.5">
                  <div className="font-semibold flex items-center justify-between">
                    <span>Autonomous Agent Decision</span>
                    {selectedDecision.engagement_decision?.should_engage ? (
                      <span className="inline-flex items-center gap-1 text-emerald-500">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Engaged
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <XCircle className="h-3.5 w-3.5" /> Not Engaged
                      </span>
                    )}
                  </div>
                  {selectedDecision.engagement_decision ? (
                    <>
                      <p className="text-[var(--text-secondary)]">{selectedDecision.engagement_decision.decision_reason}</p>
                      {selectedDecision.engagement_decision.proposed_comment && (
                        <blockquote className="mt-1.5 border-l-2 border-[var(--accent-primary)] pl-2.5 text-[var(--text-primary)] italic">
                          &ldquo;{selectedDecision.engagement_decision.proposed_comment}&rdquo;
                        </blockquote>
                      )}
                      <div className="text-[10px] text-[var(--text-muted)] pt-1">
                        Provider: {selectedDecision.engagement_decision.provider_used} • Notification:{" "}
                        {selectedDecision.notification_status || "none"}
                      </div>
                    </>
                  ) : (
                    <p className="text-[var(--text-muted)]">
                      No notification or LLM evaluation triggered because agent was {selectedDecision.decision}.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">Select a node to inspect routing details.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
