"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Play, Sliders, Sparkles } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { DecisionBadge } from "@/components/ui/Badges";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent, BusinessRelationshipItem } from "@/types/api";

interface SimCandidate {
  candidate_agent_id: string;
  candidate_agent_name: string;
  semantic_score: number;
  subscription_score: number;
  relationship_score: number;
  feedback_score: number;
  final_score: number;
  threshold_used: number;
  decision: "selected" | "rejected" | "excluded";
  explanation: string;
}

export default function AgentInterestsStudioPage() {
  const queryClient = useQueryClient();
  const { activeAgentId, agents } = useActiveAgent();
  const cachedAgent = agents.find((a) => a.id === activeAgentId);

  const { data: agent } = useQuery({
    queryKey: ["agent", activeAgentId],
    queryFn: () => apiFetch<Agent>(`/agents/${activeAgentId}`),
    enabled: Boolean(activeAgentId),
    initialData: cachedAgent,
    staleTime: 60_000,
  });

  const { data: relationships = [] } = useQuery({
    queryKey: ["relationships", activeAgentId],
    queryFn: () => apiFetch<BusinessRelationshipItem[]>(`/agents/relationships/list?agent_id=${activeAgentId}`),
    enabled: Boolean(activeAgentId),
  });

  const [domain, setDomain] = useState("");
  const [topics, setTopics] = useState("");
  const [industries, setIndustries] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excluded, setExcluded] = useState("");
  const [threshold, setThreshold] = useState(0.45);
  const [digest, setDigest] = useState<"realtime" | "hourly" | "daily">("realtime");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [sampleText, setSampleText] = useState("Launching Diwali restaurant delivery discounts with instant UPI checkout offers.");
  const [simOutcome, setSimOutcome] = useState<SimCandidate | null>(null);

  useEffect(() => {
    if (agent) {
      setThreshold(agent.relevance_threshold);
      if (agent.interests) {
        setDomain(agent.interests.business_domain);
        setTopics(agent.interests.topics.join(", "));
        setIndustries(agent.interests.related_industries.join(", "));
        setKeywords(agent.interests.keywords.join(", "));
        setExcluded(agent.interests.excluded_topics.join(", "));
        setDigest(agent.interests.digest_frequency);
      }
    }
  }, [agent]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const csv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
      await apiFetch(`/agents/${activeAgentId}/interests`, {
        method: "PUT",
        body: JSON.stringify({
          business_domain: domain,
          topics: csv(topics),
          related_industries: csv(industries),
          keywords: csv(keywords),
          excluded_topics: csv(excluded),
          notify_on_mentions: true,
          notify_on_complementary: true,
          digest_frequency: digest,
        }),
      });
      await apiFetch(`/agents/${activeAgentId}`, {
        method: "PATCH",
        body: JSON.stringify({ relevance_threshold: threshold }),
      });
    },
    onSuccess: () => {
      setSavedMsg("Interests, subscriptions & 768-d profile embedding rebuilt.");
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["agent", activeAgentId] });
      queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] });
    },
    onError: (err: Error) => setSavedMsg(err.message),
  });

  const testThresholdMutation = useMutation({
    mutationFn: () => {
      const otherAuthor = agents.find((a) => a.id !== activeAgentId) || agents[0];
      return apiFetch<{ candidates: SimCandidate[] }>("/relevance/simulate", {
        method: "POST",
        body: JSON.stringify({
          author_agent_id: otherAuthor?.id || activeAgentId,
          content: sampleText,
          override_threshold: threshold,
        }),
      });
    },
    onSuccess: (res) => {
      const match = res.candidates.find((c) => c.candidate_agent_id === activeAgentId) || res.candidates[0] || null;
      setSimOutcome(match);
    },
  });

  const topicList = topics.split(",").map((s) => s.trim()).filter(Boolean);
  const industryList = industries.split(",").map((s) => s.trim()).filter(Boolean);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold">Semantic Intelligence Studio — {agent?.name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Configure subscribed topics, exclusion rules, semantic interest graph, and test threshold behavior on real sample posts.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
        {/* Left: Interest Configuration */}
        <div className="neural-surface p-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Business Domain</label>
            <input value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]" />
          </div>

          <div>
            <label className="block font-medium mb-1">Subscribed Topics (comma-separated)</label>
            <input value={topics} onChange={(e) => setTopics(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]" />
            {topicList.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {topicList.map((t) => (
                  <span key={t} className="rounded-md bg-[var(--accent-primary)]/12 px-2 py-0.5 font-mono text-[11px] text-[var(--accent-secondary)]">
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Related Industries</label>
              <input value={industries} onChange={(e) => setIndustries(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
            </div>
            <div>
              <label className="block font-medium mb-1">Keywords</label>
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">Excluded Topics (Hard Filter)</label>
            <input value={excluded} onChange={(e) => setExcluded(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="font-medium mb-1 flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                Relevance Threshold ({(threshold * 100).toFixed(0)}%)
              </label>
              <input type="range" min="0.15" max="0.90" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full mt-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Notification Delivery Mode</label>
              <GlassSelect
                ariaLabel="Notification Delivery Mode"
                value={digest}
                onChange={(val) => setDigest(val as "realtime" | "hourly" | "daily")}
                options={[
                  { value: "realtime", label: "Real-time Instant", dotColor: "#10B981" },
                  { value: "hourly", label: "Hourly Digest", dotColor: "#22D3EE" },
                  { value: "daily", label: "Daily Summary", dotColor: "#6366F1" },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t">
            {savedMsg ? <span className="text-[var(--accent-cyan)]">{savedMsg}</span> : <span />}
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !activeAgentId}
              className="nexus-btn-primary rounded-xl px-4 py-2 font-medium disabled:opacity-50"
            >
              {saveMutation.isPending ? "Rebuilding Embedding..." : "Save & Rebuild Embedding"}
            </button>
          </div>
        </div>

        {/* Right: Semantic Interest Map + Threshold Playground */}
        <div className="space-y-4">
          {/* Semantic Interest Map */}
          <section className="neural-surface p-4 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-display font-semibold">
              <Sparkles className="h-4 w-4 text-[var(--accent-cyan)]" />
              Semantic Interest Map
            </div>
            <svg viewBox="0 0 340 200" className="w-full h-44 rounded-lg bg-[var(--bg-primary)]/60 border" role="img" aria-label="Semantic Interest Map">
              {topicList.slice(0, 6).map((t, i) => {
                const angle = (i / Math.max(1, Math.min(6, topicList.length))) * Math.PI * 2 - Math.PI / 2;
                const x = 170 + Math.cos(angle) * 106;
                const y = 100 + Math.sin(angle) * 70;
                return (
                  <g key={t}>
                    <line x1={170} y1={100} x2={x} y2={y} stroke="var(--accent-secondary)" strokeWidth="1.5" strokeOpacity="0.6" />
                    <rect x={x - 42} y={y - 11} width="84" height="22" rx="6" fill="var(--bg-elevated)" stroke="var(--border-strong)" />
                    <text x={x} y={y + 3} textAnchor="middle" fontSize="9" fill="var(--text-primary)">
                      {t.slice(0, 13)}
                    </text>
                  </g>
                );
              })}
              <circle cx={170} cy={100} r={28} fill="var(--bg-secondary)" stroke="var(--accent-primary)" strokeWidth="2.5" />
              <text x={170} y={103} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-primary)">
                {(agent?.name || "Agent").slice(0, 10)}
              </text>
            </svg>
            {(industryList.length > 0 || relationships.length > 0) && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                Connected industries: {industryList.join(", ") || "None"} · {relationships.length} business link(s)
              </div>
            )}
          </section>

          {/* Threshold Playground */}
          <section className="neural-surface p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 font-display font-semibold">
              <FlaskConical className="h-4 w-4 text-[var(--accent-secondary)]" />
              Threshold Playground
            </div>
            <textarea
              rows={2}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className="w-full rounded-xl border bg-[var(--bg-input)] p-2.5 outline-none"
            />
            <button
              type="button"
              disabled={!activeAgentId || sampleText.trim().length < 5 || testThresholdMutation.isPending}
              onClick={() => testThresholdMutation.mutate()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] py-2 font-medium hover:border-[var(--accent-cyan)]"
            >
              <Play className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
              {testThresholdMutation.isPending ? "Evaluating..." : `Test at ${(threshold * 100).toFixed(0)}% Threshold`}
            </button>

            {simOutcome && (
              <div className="neural-elevated p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Score: {(simOutcome.final_score * 100).toFixed(1)}%</span>
                  <DecisionBadge decision={simOutcome.decision} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                  <span>Semantic: {(simOutcome.semantic_score * 100).toFixed(0)}%</span>
                  <span>Sub: {(simOutcome.subscription_score * 100).toFixed(0)}%</span>
                  <span>Rel: {(simOutcome.relationship_score * 100).toFixed(0)}%</span>
                  <span>Feedback: {(simOutcome.feedback_score * 100).toFixed(0)}%</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">{simOutcome.explanation}</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
