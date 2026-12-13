"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Sliders } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { SettingsShell } from "@/components/settings/SettingsShell";

export default function AdminSettingsPage() {
  const { data: relSettings } = useQuery({
    queryKey: ["relevance", "settings"],
    queryFn: () => apiFetch<{ weights: Record<string, number>; default_threshold: number }>("/relevance/settings"),
  });

  const [semantic, setSemantic] = useState(0.55);
  const [subscription, setSubscription] = useState(0.20);
  const [relationship, setRelationship] = useState(0.15);
  const [feedback, setFeedback] = useState(0.10);
  const [threshold, setThreshold] = useState(0.45);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (relSettings) {
      setSemantic(relSettings.weights.semantic ?? 0.55);
      setSubscription(relSettings.weights.subscription ?? 0.20);
      setRelationship(relSettings.weights.relationship ?? 0.15);
      setFeedback(relSettings.weights.feedback ?? 0.10);
      setThreshold(relSettings.default_threshold ?? 0.45);
    }
  }, [relSettings]);

  const saveWeightsMutation = useMutation({
    mutationFn: () =>
      apiFetch("/relevance/settings", {
        method: "PUT",
        body: JSON.stringify({ semantic, subscription, relationship, feedback, default_threshold: threshold }),
      }),
    onSuccess: () => setSavedMsg("Relevance scoring weights & threshold updated."),
    onError: (err: Error) => setSavedMsg(err.message),
  });

  const adminGovernancePanel = (
    <div className="neural-surface p-5 space-y-4 text-xs">
      <div className="flex items-center gap-2 border-b pb-3">
        <Sliders className="h-4 w-4 text-[var(--accent-primary)]" />
        <div>
          <h2 className="font-display text-sm font-semibold">Hybrid Relevance Engine Weights</h2>
          <p className="text-[11px] text-[var(--text-muted)]">
            Configure experimental routing weights and platform default threshold across the ecosystem.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block font-medium mb-1">Semantic Similarity ({semantic.toFixed(2)})</label>
          <input type="range" min="0" max="1" step="0.05" value={semantic} onChange={(e) => setSemantic(Number(e.target.value))} className="w-full" />
        </div>
        <div>
          <label className="block font-medium mb-1">Subscription Match ({subscription.toFixed(2)})</label>
          <input type="range" min="0" max="1" step="0.05" value={subscription} onChange={(e) => setSubscription(Number(e.target.value))} className="w-full" />
        </div>
        <div>
          <label className="block font-medium mb-1">Business Relationship ({relationship.toFixed(2)})</label>
          <input type="range" min="0" max="1" step="0.05" value={relationship} onChange={(e) => setRelationship(Number(e.target.value))} className="w-full" />
        </div>
        <div>
          <label className="block font-medium mb-1">Historical Feedback ({feedback.toFixed(2)})</label>
          <input type="range" min="0" max="1" step="0.05" value={feedback} onChange={(e) => setFeedback(Number(e.target.value))} className="w-full" />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label className="font-medium">Default Threshold ({(threshold * 100).toFixed(0)}%)</label>
            <input type="range" min="0.15" max="0.90" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-40" />
          </div>
          <span className="text-[var(--text-muted)]">
            Sum: {(semantic + subscription + relationship + feedback).toFixed(2)} (target 1.00)
          </span>
        </div>
        <button
          type="button"
          onClick={() => saveWeightsMutation.mutate()}
          disabled={saveWeightsMutation.isPending}
          className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
        >
          {saveWeightsMutation.isPending ? "Saving..." : "Save Scoring Config"}
        </button>
      </div>
      {savedMsg && <p className="text-[var(--status-info)] font-medium">{savedMsg}</p>}
    </div>
  );

  return (
    <SettingsShell
      title="Platform Settings & Personalisation Centre"
      subtitle="Configure hybrid relevance scoring, profile identity, Nexus Elite themes, MFA, passkeys, accessibility, and privacy."
      topSlot={adminGovernancePanel}
    />
  );
}
