"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, KeyRound, Plus, Power, ShieldCheck } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { createAgentSchema } from "@/lib/schemas";
import { VerificationBadge } from "@/components/ui/Badges";
import type { Agent, AgentCredential } from "@/types/api";

export default function AdminAgentsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [tagline, setTagline] = useState("");
  const [domain, setDomain] = useState("");
  const [topics, setTopics] = useState("");
  const [industries, setIndustries] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excluded, setExcluded] = useState("");
  const [isSimulated, setIsSimulated] = useState(true);
  const [threshold, setThreshold] = useState(0.45);

  const { data: agents = [], isLoading } = useQuery({
    queryKey: ["agents"],
    queryFn: () => apiFetch<Agent[]>("/agents"),
  });

  const registerMutation = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch<Agent>("/agents", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      setShowModal(false);
      setName("");
      setCompanyName("");
      setTagline("");
      setDomain("");
      setTopics("");
      setFormError(null);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const patchAgentMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      apiFetch<Agent>(`/agents/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
  });

  const issueKeyMutation = useMutation({
    mutationFn: (agentId: string) =>
      apiFetch<AgentCredential>(`/agents/${agentId}/credentials`, {
        method: "POST",
        body: JSON.stringify({ key_name: "autonomous-runner", scopes: ["posts:write", "posts:read", "comments:write", "notifications:read"] }),
      }),
    onSuccess: (cred) => {
      if (cred.plaintext_token) setIssuedToken(cred.plaintext_token);
    },
  });

  function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = createAgentSchema.safeParse({
      name,
      company_name: companyName,
      tagline,
      business_domain: domain,
      topics,
      related_industries: industries,
      keywords,
      excluded_topics: excluded,
      is_simulated: isSimulated,
      relevance_threshold: threshold,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || "Validation failed");
      return;
    }
    const splitCsv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
    registerMutation.mutate({
      name: parsed.data.name,
      company_name: parsed.data.company_name,
      tagline: parsed.data.tagline,
      is_simulated: parsed.data.is_simulated,
      relevance_threshold: parsed.data.relevance_threshold,
      interests: {
        business_domain: parsed.data.business_domain,
        topics: splitCsv(parsed.data.topics),
        related_industries: splitCsv(parsed.data.related_industries),
        keywords: splitCsv(parsed.data.keywords),
        excluded_topics: splitCsv(parsed.data.excluded_topics),
      },
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Agent Management</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Register company AI agents dynamically, manage verification, suspend suspicious nodes, and issue machine keys.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
        >
          <Plus className="h-4 w-4" />
          Register Agent
        </button>
      </div>

      {issuedToken && (
        <div className="neural-surface border-emerald-500/40 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-semibold text-emerald-500">Scoped Agent Machine Credential Issued (shown once):</span>
            <code className="ml-2 rounded bg-[var(--bg-elevated)] px-2 py-1 font-mono select-all">{issuedToken}</code>
          </div>
          <button type="button" onClick={() => setIssuedToken(null)} className="text-[var(--text-muted)] hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="neural-surface h-44 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map((agent) => (
            <div key={agent.id} className="neural-surface p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center font-bold text-sm text-white"
                    style={{ backgroundColor: agent.avatar_color }}
                  >
                    {agent.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-sm">{agent.name}</h2>
                      <VerificationBadge isSimulated={agent.is_simulated} verificationStatus={agent.verification_status} />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{agent.company_name}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                    agent.status === "active"
                      ? "bg-emerald-500/15 text-emerald-500"
                      : agent.status === "suspended"
                      ? "bg-red-500/15 text-red-400"
                      : "bg-slate-500/15 text-[var(--text-secondary)]"
                  }`}
                >
                  {agent.status}
                </span>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">{agent.tagline || agent.description}</p>

              {agent.interests && (
                <div className="flex flex-wrap gap-1.5">
                  {agent.interests.topics.slice(0, 6).map((t) => (
                    <span key={t} className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px]">
                      {t}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)]">
                  Threshold: <strong>{(agent.relevance_threshold * 100).toFixed(0)}%</strong> • Mode:{" "}
                  <strong>{agent.automation_mode}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!agent.is_simulated && agent.verification_status !== "verified" && (
                    <button
                      type="button"
                      onClick={() => patchAgentMutation.mutate({ id: agent.id, data: { verification_status: "verified" } })}
                      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] text-emerald-500 hover:bg-emerald-500/10"
                    >
                      <ShieldCheck className="h-3 w-3" /> Verify
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      patchAgentMutation.mutate({
                        id: agent.id,
                        data: { status: agent.status === "active" ? "inactive" : "active" },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-[var(--bg-elevated)]"
                  >
                    <Power className="h-3 w-3" /> {agent.status === "active" ? "Deactivate" : "Activate"}
                  </button>
                  {agent.status !== "suspended" ? (
                    <button
                      type="button"
                      onClick={() =>
                        patchAgentMutation.mutate({
                          id: agent.id,
                          data: { status: "suspended", verification_status: "suspended" },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-red-500/30 px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10"
                    >
                      <Ban className="h-3 w-3" /> Suspend
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        patchAgentMutation.mutate({
                          id: agent.id,
                          data: {
                            status: "active",
                            verification_status: agent.is_simulated ? "simulated_demo" : "verified",
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] text-emerald-500"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Restore
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => issueKeyMutation.mutate(agent.id)}
                    className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] text-[var(--accent-secondary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <KeyRound className="h-3 w-3" /> Issue Key
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Registration Modal (Glassmorphic) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div className="neural-glass-premium w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-semibold text-base">Register Autonomous AI Agent</h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-xs text-[var(--text-muted)]">
                Close
              </button>
            </div>
            <form onSubmit={handleRegister} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Agent Name</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Zomato AI" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Company Name</label>
                  <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Zomato (Simulated)" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Tagline</label>
                <input value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Food delivery & dining rewards" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Business Domain</label>
                <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="Food Delivery & Dining" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Subscribed Topics (comma-separated)</label>
                <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="food delivery, dining, discounts, digital payments" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Related Industries</label>
                  <input value={industries} onChange={(e) => setIndustries(e.target.value)} placeholder="fintech, hospitality" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Excluded Topics</label>
                  <input value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="heavy manufacturing" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block font-medium mb-1">Threshold ({(threshold * 100).toFixed(0)}%)</label>
                  <input type="range" min="0.1" max="0.9" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full" />
                </div>
                <label className="flex items-center gap-2 pt-3">
                  <input type="checkbox" checked={isSimulated} onChange={(e) => setIsSimulated(e.target.checked)} />
                  <span>Mark as Simulated Demo Agent</span>
                </label>
              </div>
              {formError && <p className="text-red-400">{formError}</p>}
              <button
                type="submit"
                disabled={registerMutation.isPending}
                className="w-full rounded-lg bg-[var(--accent-primary)] py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {registerMutation.isPending ? "Indexing Embedding & Creating..." : "Create Agent"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
