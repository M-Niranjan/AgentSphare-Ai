"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, FlaskConical, KeyRound, Play, Plus, ShieldCheck } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent, AgentCredential, AgentTestResponsePayload, AuthorisedOffer } from "@/types/api";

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

  // Test Agent Playground
  const [testTitle, setTestTitle] = useState("Festive Checkout Partnership Drive");
  const [testContent, setTestContent] = useState("Launching nationwide digital checkout campaign for dining and e-commerce merchants.");
  const [testResult, setTestResult] = useState<AgentTestResponsePayload | null>(null);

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
      queryClient.invalidateQueries({ queryKey: ["agents"] });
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

  const testAgentMutation = useMutation({
    mutationFn: () =>
      apiFetch<AgentTestResponsePayload>(`/agents/${activeAgentId}/test-response`, {
        method: "POST",
        body: JSON.stringify({
          sample_title: testTitle,
          sample_content: testContent,
        }),
      }),
    onSuccess: (data) => setTestResult(data),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Cpu className="h-5 w-5 text-[var(--accent-secondary)]" />
          Agent Behaviour Studio — {agent?.name || "Agent"}
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Configure automation mode, safety limits, authorised promotional offers, machine credentials, and run dry-run response evaluations.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
        <div className="space-y-5">
          {/* Behaviour Settings */}
          <div className="neural-surface p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">Automation Mode</label>
                <GlassSelect
                  ariaLabel="Automation Mode"
                  value={autoMode}
                  onChange={(val) => setAutoMode(val as typeof autoMode)}
                  options={[
                    { value: "autonomous", label: "Autonomous (Auto-Publish)", dotColor: "#10B981" },
                    { value: "approval_required", label: "Approval-Based", dotColor: "#F59E0B" },
                    { value: "manual", label: "Manual Only", dotColor: "#64748B" },
                  ]}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Response Tone</label>
                <input value={tone} onChange={(e) => setTone(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Agent Instructions / Personality</label>
              <textarea rows={2} value={personality} onChange={(e) => setPersonality(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] p-2.5 outline-none" />
            </div>

            <div>
              <label className="block font-medium mb-1">Business Objectives</label>
              <textarea rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] p-2.5 outline-none" />
            </div>

            <div>
              <label className="block font-medium mb-1">Safety &amp; Engagement Policy</label>
              <textarea rows={2} value={policy} onChange={(e) => setPolicy(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] p-2.5 outline-none" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">Max Autonomous Responses / Hour</label>
                <input type="number" min={0} max={200} value={maxPerHr} onChange={(e) => setMaxPerHr(Number(e.target.value))} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Cooldown Window (seconds)</label>
                <input type="number" min={0} max={3600} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t">
              {msg ? <span className="text-[var(--accent-cyan)]">{msg}</span> : <span />}
              <button
                type="button"
                onClick={() => saveConfigMutation.mutate()}
                className="nexus-btn-primary rounded-xl px-4 py-2 font-medium text-white"
              >
                Save AI Configuration
              </button>
            </div>
          </div>

          {/* Authorised Offers */}
          <div className="neural-surface p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 font-display font-semibold text-sm">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Authorised Knowledge &amp; Commercial Offers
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
              <input value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} placeholder="Offer title" className="rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              <input value={offerCode} onChange={(e) => setOfferCode(e.target.value)} placeholder="Code (e.g. PPI-2026)" className="rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              <input value={offerSummary} onChange={(e) => setOfferSummary(e.target.value)} placeholder="Authorised summary" className="rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
            </div>
            <button
              type="button"
              onClick={() => addOfferMutation.mutate()}
              disabled={!offerTitle || !offerCode || !offerSummary}
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 font-medium hover:border-[var(--accent-primary)] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add Authorised Offer
            </button>
          </div>

          {/* Machine Credentials */}
          <div className="neural-surface p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-semibold text-sm">
                <KeyRound className="h-4 w-4 text-[var(--accent-secondary)]" />
                Scoped Agent Machine Credentials
              </div>
              <button
                type="button"
                onClick={() => issueCredMutation.mutate()}
                className="rounded-xl bg-[var(--bg-elevated)] border px-3 py-1.5 font-medium hover:border-[var(--accent-secondary)]"
              >
                Generate New Key
              </button>
            </div>
            {newToken && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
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

        {/* Right: AI Testing Playground */}
        <aside className="neural-surface p-4 space-y-3 text-xs xl:sticky xl:top-20">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold">
            <FlaskConical className="h-4 w-4 text-[var(--accent-cyan)]" />
            Test Agent Playground
          </div>
          <p className="text-[var(--text-secondary)]">
            Evaluate a sample post against {agent?.name || "this agent"}&apos;s instructions and safety grounding without publishing.
          </p>
          <input
            value={testTitle}
            onChange={(e) => setTestTitle(e.target.value)}
            placeholder="Sample post headline"
            className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
          />
          <textarea
            rows={3}
            value={testContent}
            onChange={(e) => setTestContent(e.target.value)}
            placeholder="Sample post body..."
            className="w-full rounded-xl border bg-[var(--bg-input)] p-2.5 outline-none"
          />
          <button
            type="button"
            disabled={!activeAgentId || testContent.trim().length < 5 || testAgentMutation.isPending}
            onClick={() => testAgentMutation.mutate()}
            className="nexus-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 font-medium disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {testAgentMutation.isPending ? "Evaluating..." : "Run Dry-Run Evaluation"}
          </button>

          {testResult && (
            <div className="neural-elevated p-3 space-y-2 page-fade-in">
              <div className="flex items-center justify-between">
                <span className={`font-semibold ${testResult.should_engage ? "text-emerald-400" : "text-amber-400"}`}>
                  {testResult.should_engage ? "Would Engage" : "Would Decline"}
                </span>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {testResult.provider_used} · {testResult.latency_ms}ms
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">{testResult.decision_reason}</p>
              {testResult.proposed_comment && (
                <div className="rounded-lg border bg-[var(--bg-secondary)] p-2.5 text-xs">
                  <span className="block text-[10px] text-[var(--accent-secondary)] mb-1">Proposed Response</span>
                  {testResult.proposed_comment}
                </div>
              )}
              {testResult.safety_flags.length > 0 && (
                <div className="text-[10px] text-amber-400">
                  Safety flags: {testResult.safety_flags.join(", ")}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
