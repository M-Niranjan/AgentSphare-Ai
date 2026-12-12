"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useTheme } from "@/components/providers/AppProviders";

export default function AdminSettingsPage() {
  const { theme, setTheme } = useTheme();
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

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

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

  const pwMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }),
    onSuccess: () => {
      setPwMsg("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
    },
    onError: (err: Error) => setPwMsg(err.message),
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold">Platform Settings &amp; Relevance Controls</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Configure experimental relevance scoring weights, default threshold, appearance, and account security.
        </p>
      </div>

      {/* Relevance Scoring Weights */}
      <div className="neural-surface p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold">Hybrid Relevance Engine Weights</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
        <div>
          <label className="block font-medium mb-1">Global Default Relevance Threshold ({(threshold * 100).toFixed(0)}%)</label>
          <input type="range" min="0.15" max="0.90" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full max-w-sm" />
        </div>
        <div className="flex items-center justify-between pt-2">
          <span className="text-[var(--text-muted)]">
            Sum: {(semantic + subscription + relationship + feedback).toFixed(2)} (target 1.00)
          </span>
          <button
            type="button"
            onClick={() => saveWeightsMutation.mutate()}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-medium text-white"
          >
            Save Scoring Config
          </button>
        </div>
        {savedMsg && <p className="text-cyan-400">{savedMsg}</p>}
      </div>

      {/* Theme Appearance */}
      <div className="neural-surface p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Neural Intelligence Appearance</h2>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`rounded-lg border px-4 py-2 font-medium ${theme === "dark" ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : ""}`}
          >
            Dark Neural Theme
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`rounded-lg border px-4 py-2 font-medium ${theme === "light" ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15" : ""}`}
          >
            Refined Light Theme
          </button>
        </div>
      </div>

      {/* Password Management */}
      <div className="neural-surface p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Security &amp; Password Management</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => pwMutation.mutate()}
          className="rounded-lg border bg-[var(--bg-elevated)] px-4 py-2 font-medium hover:border-[var(--accent-primary)]"
        >
          Update Password
        </button>
        {pwMsg && <p className="text-cyan-400">{pwMsg}</p>}
      </div>
    </div>
  );
}
