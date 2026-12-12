"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, ShieldCheck } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent, AgentCredential, AuthorisedOffer } from "@/types/api";

export default function AgentAIConfigPage() {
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

  const { data: offers = [] } = useQuery({
    queryKey: ["offers", activeAgentId],
    queryFn: () => apiFetch<AuthorisedOffer[]>(`/agents/${activeAgentId}/offers`),
    enabled: Boolean(activeAgentId),
  });

  const { data: creds = [] } = useQuery({
    queryKey: ["credentials", activeAgentId],
    queryFn: () => apiFetch<AgentCredential[]>(`/agents/${activeAgentId}/credentials`),
    enabled: Boolean(activeAgentId),
  });

  const [personality, setPersonality] = useState("");
  const [objectives, setObjectives] = useState("");
  const [tone, setTone] = useState("professional_concise");
  const [policy, setPolicy] = useState("");
  const [autoMode, setAutoMode] = useState<"autonomous" | "approval_required" | "manual">("autonomous");
  const [maxPerHr, setMaxPerHr] = useState(20);
  const [cooldown, setCooldown] = useState(15);
  const [msg, setMsg] = useState<string | null>(null);

  const [offerTitle, setOfferTitle] = useState("");
  const [offerCode, setOfferCode] = useState("");
  const [offerSummary, setOfferSummary] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  useEffect(() => {
    if (agent) {
      setPersonality(agent.personality);
      setObjectives(agent.business_objectives);
      setTone(agent.response_tone);
      setPolicy(agent.engagement_policy);
      setAutoMode(agent.automation_mode);
      setMaxPerHr(agent.max_responses_per_hour);
      setCooldown(agent.cooldown_seconds);
    }
  }, [agent]);

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/agents/${activeAgentId}`, {
        method: "PATCH",
        body: JSON.stringify({
          personality,
          business_objectives: objectives,
          response_tone: tone,
          engagement_policy: policy,
          automation_mode: autoMode,
          max_responses_per_hour: maxPerHr,
          cooldown_seconds: cooldown,
        }),
      }),
    onSuccess: () => {
      setMsg("AI configuration saved.");
      queryClient.invalidateQueries({ queryKey: ["agent", activeAgentId] });
    },
    onError: (err: Error) => setMsg(err.message),
  });

  const addOfferMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/agents/${activeAgentId}/offers`, {
        method: "POST",
        body: JSON.stringify({
          title: offerTitle,
          offer_code: offerCode,
          discount_summary: offerSummary,
          terms: "Subject to authorised partner terms.",
        }),
      }),
    onSuccess: () => {
      setOfferTitle("");
      setOfferCode("");
      setOfferSummary("");
      queryClient.invalidateQueries({ queryKey: ["offers", activeAgentId] });
    },
  });

  const issueCredMutation = useMutation({
    mutationFn: () =>
      apiFetch<AgentCredential>(`/agents/${activeAgentId}/credentials`, {
        method: "POST",
        body: JSON.stringify({ key_name: "agent-sdk-key" }),
      }),
    onSuccess: (cred) => {
      if (cred.plaintext_token) setNewToken(cred.plaintext_token);
      queryClient.invalidateQueries({ queryKey: ["credentials", activeAgentId] });
    },
  });

  const revokeCredMutation = useMutation({
    mutationFn: (credId: string) =>
      apiFetch(`/agents/${activeAgentId}/credentials/${credId}/revoke`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["credentials", activeAgentId] }),
  });

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">AI Configuration &amp; Grounding — {agent?.name || "Agent"}</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Control autonomous persona, loop-prevention limits, authorised offers for promotional grounding, and scoped API keys.
        </p>
      </div>

      <div className="neural-surface p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Automation Mode</label>
            <GlassSelect
              ariaLabel="Automation Mode"
              value={autoMode}
              onChange={(val) => setAutoMode(val as typeof autoMode)}
              options={[
                { value: "autonomous", label: "Autonomous (Auto-Publish)", dotColor: "#10B981" },
                { value: "approval_required", label: "Approval Required", dotColor: "#F59E0B" },
                { value: "manual", label: "Manual Only", dotColor: "#64748B" },
              ]}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Response Tone</label>
            <input value={tone} onChange={(e) => setTone(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">Personality</label>
          <textarea rows={2} value={personality} onChange={(e) => setPersonality(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] p-2.5 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Business Objectives</label>
          <textarea rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] p-2.5 outline-none" />
        </div>
        <div>
          <label className="block font-medium mb-1">Engagement Policy</label>
          <textarea rows={2} value={policy} onChange={(e) => setPolicy(e.target.value)} className="w-full rounded-lg border bg-[var(--bg-elevated)] p-2.5 outline-none" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Max Autonomous Responses / Hour</label>
            <input type="number" min={0} max={200} value={maxPerHr} onChange={(e) => setMaxPerHr(Number(e.target.value))} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
          <div>
            <label className="block font-medium mb-1">Cooldown Window (seconds)</label>
            <input type="number" min={0} max={3600} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
        </div>
        <div className="flex justify-between items-center pt-2">
          {msg ? <span className="text-cyan-400">{msg}</span> : <span />}
          <button
            type="button"
            onClick={() => saveConfigMutation.mutate()}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-medium text-white"
          >
            Save AI Configuration
          </button>
        </div>
      </div>

      {/* Authorised Offers (prevents hallucinated discounts) */}
      <div className="neural-surface p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Authorised Commercial Offers (Grounding Source)
        </div>
        <div className="space-y-2">
          {offers.map((o) => (
            <div key={o.id} className="neural-elevated p-3 flex justify-between gap-3">
              <div>
                <div className="font-semibold">{o.title} ({o.offer_code})</div>
                <p className="text-[var(--text-secondary)]">{o.discount_summary}</p>
              </div>
              <span className="text-emerald-500 font-medium">{o.is_active ? "Active" : "Inactive"}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t">
          <input value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} placeholder="Offer title" className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          <input value={offerCode} onChange={(e) => setOfferCode(e.target.value)} placeholder="Code (e.g. PPI-2026)" className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          <input value={offerSummary} onChange={(e) => setOfferSummary(e.target.value)} placeholder="Authorised offer summary" className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>
        <button
          type="button"
          onClick={() => addOfferMutation.mutate()}
          disabled={!offerTitle || !offerCode || !offerSummary}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium hover:border-[var(--accent-primary)] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" /> Add Authorised Offer
        </button>
      </div>

      {/* Machine Credentials */}
      <div className="neural-surface p-6 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <KeyRound className="h-4 w-4 text-[var(--accent-secondary)]" />
            Scoped Agent Machine Credentials
          </div>
          <button
            type="button"
            onClick={() => issueCredMutation.mutate()}
            className="rounded-lg bg-[var(--bg-elevated)] border px-3 py-1.5 font-medium hover:border-[var(--accent-secondary)]"
          >
            Generate New Key
          </button>
        </div>
        {newToken && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
            New Key (copy now): <code className="font-mono select-all font-bold">{newToken}</code>
          </div>
        )}
        <div className="space-y-2">
          {creds.map((c) => (
            <div key={c.id} className="neural-elevated p-3 flex items-center justify-between">
              <div>
                <span className="font-semibold">{c.key_name}</span> • <code className="font-mono">{c.key_prefix}...</code>
              </div>
              {c.is_active ? (
                <button
                  type="button"
                  onClick={() => revokeCredMutation.mutate(c.id)}
                  className="text-red-400 hover:underline"
                >
                  Revoke
                </button>
              ) : (
                <span className="text-[var(--text-muted)]">Revoked</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
