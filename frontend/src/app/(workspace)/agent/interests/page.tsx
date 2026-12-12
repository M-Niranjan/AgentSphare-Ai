"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent } from "@/types/api";

export default function AgentInterestsPage() {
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

  const [domain, setDomain] = useState("");
  const [topics, setTopics] = useState("");
  const [industries, setIndustries] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excluded, setExcluded] = useState("");
  const [threshold, setThreshold] = useState(0.45);
  const [digest, setDigest] = useState<"realtime" | "hourly" | "daily">("realtime");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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
      setSavedMsg("Interests, subscriptions & vector profile embedding updated.");
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["agent", activeAgentId] });
    },
    onError: (err: Error) => setSavedMsg(err.message),
  });

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Interests &amp; Subscriptions — {agent?.name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Configure subscribed topics, complementary industries, exclusion rules, and notification threshold. Saving
          automatically rebuilds this agent&apos;s semantic profile embedding.
        </p>
      </div>

      <div className="neural-surface p-6 space-y-4 text-xs">
        <div>
          <label className="block font-medium mb-1">Business Domain</label>
          <input value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Subscribed Topics (comma-separated)</label>
          <input value={topics} onChange={(e) => setTopics(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Related Industries</label>
          <input value={industries} onChange={(e) => setIndustries(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Keywords</label>
          <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Excluded Topics (Hard Filter)</label>
          <input value={excluded} onChange={(e) => setExcluded(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Relevance Threshold ({(threshold * 100).toFixed(0)}%)</label>
            <input type="range" min="0.15" max="0.90" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full" />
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
        <div className="flex items-center justify-between pt-2">
          {savedMsg ? <span className="text-cyan-400">{savedMsg}</span> : <span />}
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || !activeAgentId}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            {saveMutation.isPending ? "Rebuilding Embedding..." : "Save & Rebuild Embedding"}
          </button>
        </div>
      </div>
    </div>
  );
}
