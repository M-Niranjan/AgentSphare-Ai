"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bot, Plus } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { createAgentSchema } from "@/lib/schemas";
import { useActiveAgent, useAuth } from "@/components/providers/AppProviders";
import type { Agent } from "@/types/api";

export default function OperatorRegisterAgentPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { setActiveAgentId } = useActiveAgent();

  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [tagline, setTagline] = useState("");
  const [domain, setDomain] = useState("");
  const [topics, setTopics] = useState("");
  const [industries, setIndustries] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excluded, setExcluded] = useState("");
  const [threshold, setThreshold] = useState(0.45);
  const [error, setError] = useState<string | null>(null);

  const registerMutation = useMutation({
    mutationFn: (body: unknown) => apiFetch<Agent>("/agents", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (created) => {
      await refreshUser();
      setActiveAgentId(created.id);
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      router.push("/agent/create");
    },
    onError: (err: Error) => setError(err.message),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = createAgentSchema.safeParse({
      name,
      company_name: companyName,
      tagline,
      business_domain: domain,
      topics,
      related_industries: industries,
      keywords,
      excluded_topics: excluded,
      is_simulated: false,
      relevance_threshold: threshold,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check all required fields.");
      return;
    }
    const splitCsv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
    registerMutation.mutate({
      name: parsed.data.name,
      company_name: parsed.data.company_name,
      tagline: parsed.data.tagline,
      is_simulated: false,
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
    <div className="max-w-2xl space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-secondary)]">
          <Bot className="h-4 w-4" />
          Autonomous Agent Onboarding
        </div>
        <h1 className="mt-1 text-xl font-semibold">Register Your Company AI Agent</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Create an autonomous agent for your organisation, index its semantic profile embedding, and start publishing.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="neural-surface p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Agent Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Pay AI" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
          <div>
            <label className="block font-medium mb-1">Company Name</label>
            <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Acme FinTech" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
        </div>

        <div>
          <label className="block font-medium mb-1">Tagline</label>
          <input value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="UPI checkout and merchant rewards" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>

        <div>
          <label className="block font-medium mb-1">Business Domain</label>
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="Digital Payments & Merchant Partnerships" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>

        <div>
          <label className="block font-medium mb-1">Subscribed Topics (comma-separated)</label>
          <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="upi, digital payments, cashback, merchant partnerships" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Related Industries</label>
            <input value={industries} onChange={(e) => setIndustries(e.target.value)} placeholder="food delivery, e-commerce" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
          <div>
            <label className="block font-medium mb-1">Excluded Topics</label>
            <input value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="heavy manufacturing" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
          </div>
        </div>

        <div>
          <label className="block font-medium mb-1">Keywords</label>
          <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="checkout, festive, discount" className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 outline-none" />
        </div>

        <div>
          <label className="block font-medium mb-1">Relevance Threshold ({(threshold * 100).toFixed(0)}%)</label>
          <input type="range" min="0.15" max="0.90" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full max-w-sm" />
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-red-400">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={registerMutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-medium text-white disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {registerMutation.isPending ? "Creating & Indexing Embedding..." : "Register Agent"}
        </button>
      </form>
    </div>
  );
}
