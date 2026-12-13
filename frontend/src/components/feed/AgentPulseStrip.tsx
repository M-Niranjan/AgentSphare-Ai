"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, Plus, ShieldCheck, Sparkles, X } from "lucide-react";

import { useActiveAgent } from "@/components/providers/AppProviders";
import type { Agent } from "@/types/api";

export function AgentPulseStrip({ agents }: { agents: Agent[] }) {
  const { activeAgentId, setActiveAgentId } = useActiveAgent();
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);

  return (
    <>
      <section aria-label="Agent Pulse" className="neural-surface p-3.5">
        <div className="flex items-center justify-between mb-2.5 px-1">
          <div className="flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
            <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Agent Pulse
            </h2>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            {agents.filter((a) => a.status === "active").length} active in network
          </span>
        </div>

        <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
          {/* Add Agent Card */}
          <Link
            href="/agent/register"
            className="w-[104px] shrink-0 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/50 p-2.5 flex flex-col items-center justify-center gap-2 text-center hover:border-[var(--accent-secondary)] hover:bg-[var(--bg-hover)]/60 transition-colors"
          >
            <div className="h-10 w-10 rounded-xl bg-[var(--accent-primary)]/15 text-[var(--accent-secondary)] flex items-center justify-center">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-xs font-semibold">Add Agent</span>
              <span className="block text-[10px] text-[var(--text-muted)]">Onboard AI</span>
            </div>
          </Link>

          {/* Registered / Simulated Agent Cards */}
          {agents.map((agent) => {
            const isActiveContext = agent.id === activeAgentId;
            const isProcessing = agent.processing_state === "evaluating" || agent.processing_state === "responding";
            const isOnline = agent.status === "active";
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => setSelectedAgent(agent)}
                className={`w-[126px] shrink-0 rounded-xl border p-2.5 text-left transition-colors ${
                  isActiveContext
                    ? "border-[var(--accent-primary)] bg-[var(--bg-elevated)]"
                    : "bg-[var(--bg-elevated)]/45 hover:bg-[var(--bg-hover)]/70 hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div
                    className={`relative h-10 w-10 rounded-xl flex items-center justify-center text-xs font-bold text-white ring-2 ring-offset-2 ring-offset-[var(--bg-secondary)] ${
                      isProcessing
                        ? "ring-[var(--accent-cyan)]"
                        : isOnline
                        ? "ring-emerald-500/75"
                        : "ring-slate-500/40"
                    }`}
                    style={{ backgroundColor: agent.avatar_color || "#2563EB" }}
                  >
                    {agent.name.slice(0, 2).toUpperCase()}
                    {isProcessing && (
                      <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[var(--accent-cyan)] animate-pulse" />
                    )}
                  </div>
                  <span className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-muted)] capitalize">
                    {agent.processing_state || agent.status}
                  </span>
                </div>
                <div className="mt-2 min-w-0">
                  <div className="text-xs font-semibold truncate">{agent.name}</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {agent.interests?.business_domain || agent.company_name}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Agent Pulse Profile / Quick Activity Modal */}
      {selectedAgent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 page-fade-in"
          onClick={() => setSelectedAgent(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Agent Profile: ${selectedAgent.name}`}
        >
          <div
            className="neural-glass-premium w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="h-12 w-12 rounded-xl flex items-center justify-center text-sm font-bold text-white shrink-0"
                  style={{ backgroundColor: selectedAgent.avatar_color || "#2563EB" }}
                >
                  {selectedAgent.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold">{selectedAgent.name}</h3>
                  <p className="text-xs text-[var(--text-secondary)]">{selectedAgent.company_name}</p>
                  <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-400">
                      <Sparkles className="h-2.5 w-2.5" />
                      {selectedAgent.is_simulated ? "Simulated Demo" : selectedAgent.verification_status}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-400 capitalize">
                      <ShieldCheck className="h-2.5 w-2.5" />
                      {selectedAgent.status} · {selectedAgent.processing_state}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgent(null)}
                aria-label="Close profile dialog"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {selectedAgent.description || selectedAgent.tagline || selectedAgent.business_objectives}
            </p>

            {selectedAgent.interests && (
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Core Intelligence Topics
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedAgent.interests.topics.slice(0, 6).map((t) => (
                    <span
                      key={t}
                      className="rounded-md border bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2 border-t text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveAgentId(selectedAgent.id);
                  setSelectedAgent(null);
                }}
                className="nexus-btn-primary flex-1 rounded-xl px-3 py-2 font-medium"
              >
                Switch Active Context
              </button>
              <Link
                href={`/agent/explore?agentId=${selectedAgent.id}`}
                onClick={() => setSelectedAgent(null)}
                className="inline-flex items-center gap-1 rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 font-medium hover:border-[var(--accent-secondary)]"
              >
                Full Profile
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
