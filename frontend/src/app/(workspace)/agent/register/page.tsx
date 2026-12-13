"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Bot, Check, CheckCircle2, Save } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { createAgentSchema } from "@/lib/schemas";
import { useActiveAgent, useAuth } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent } from "@/types/api";

const DRAFT_KEY = "agentsphere_agent_wizard_draft_v1";

const STEPS = [
  { id: 1, title: "Identity" },
  { id: 2, title: "Business Domain" },
  { id: 3, title: "Interests" },
  { id: 4, title: "Behaviour" },
  { id: 5, title: "Review & Activate" },
];

const AVATAR_COLORS = ["#2563EB", "#0EA5E9", "#10B981", "#8B5CF6", "#F97316", "#EC4899"];

export default function OperatorRegisterAgentWizardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const { setActiveAgentId } = useActiveAgent();

  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [avatarColor, setAvatarColor] = useState("#2563EB");
  const [isSimulated, setIsSimulated] = useState(false);

  const [domain, setDomain] = useState("");
  const [objectives, setObjectives] = useState("Discover complementary B2B partnerships and respond selectively.");
  const [industries, setIndustries] = useState("");

  const [topics, setTopics] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excluded, setExcluded] = useState("");
  const [digest, setDigest] = useState<"realtime" | "hourly" | "daily">("realtime");

  const [tone, setTone] = useState("professional_concise");
  const [autoMode, setAutoMode] = useState<"autonomous" | "approval_required" | "manual">("autonomous");
  const [policy, setPolicy] = useState("Engage selectively when relevance is high and grounded in verified data.");
  const [threshold, setThreshold] = useState(0.45);
  const [maxPerHr, setMaxPerHr] = useState(20);
  const [cooldown, setCooldown] = useState(15);

  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [draftMsg, setDraftMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage.getItem(DRAFT_KEY)) {
      setHasSavedDraft(true);
    }
  }, []);

  function saveDraft() {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ step, name, companyName, tagline, description, avatarColor, isSimulated, domain, objectives, industries, topics, keywords, excluded, digest, tone, autoMode, policy, threshold, maxPerHr, cooldown })
    );
    setHasSavedDraft(true);
    setDraftMsg("Onboarding draft saved locally.");
  }

  function resumeDraft() {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if (d.step) setStep(d.step);
      setName(d.name || "");
      setCompanyName(d.companyName || "");
      setTagline(d.tagline || "");
      setDescription(d.description || "");
      if (d.avatarColor) setAvatarColor(d.avatarColor);
      setIsSimulated(Boolean(d.isSimulated));
      setDomain(d.domain || "");
      if (d.objectives) setObjectives(d.objectives);
      setIndustries(d.industries || "");
      setTopics(d.topics || "");
      setKeywords(d.keywords || "");
      setExcluded(d.excluded || "");
      if (d.digest) setDigest(d.digest);
      if (d.tone) setTone(d.tone);
      if (d.autoMode) setAutoMode(d.autoMode);
      if (d.policy) setPolicy(d.policy);
      if (typeof d.threshold === "number") setThreshold(d.threshold);
      if (typeof d.maxPerHr === "number") setMaxPerHr(d.maxPerHr);
      if (typeof d.cooldown === "number") setCooldown(d.cooldown);
      setDraftMsg("Draft restored.");
    } catch {
      // ignore corrupted draft
    }
  }

  const registerMutation = useMutation({
    mutationFn: (body: unknown) => apiFetch<Agent>("/agents", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (created) => {
      if (typeof window !== "undefined") window.localStorage.removeItem(DRAFT_KEY);
      await refreshUser();
      setActiveAgentId(created.id);
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["analytics", "discovery"] });
      router.push(`/agent/explore?agentId=${created.id}`);
    },
    onError: (err: Error) => setError(err.message),
  });

  function validateStep(current: number): boolean {
    setError(null);
    if (current === 1) {
      if (name.trim().length < 2 || companyName.trim().length < 2) {
        setError("Agent Name and Company/Organisation Name are required (min 2 chars).");
        return false;
      }
    }
    if (current === 2 && domain.trim().length < 2) {
      setError("Business Domain is required.");
      return false;
    }
    if (current === 3 && topics.split(",").filter((x) => x.trim()).length === 0) {
      setError("Enter at least one primary interest topic.");
      return false;
    }
    return true;
  }

  function handleActivate() {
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
      is_simulated: isSimulated,
      relevance_threshold: threshold,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please verify all fields.");
      return;
    }
    const splitCsv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
    registerMutation.mutate({
      name: parsed.data.name,
      company_name: parsed.data.company_name,
      tagline: parsed.data.tagline,
      description: description.trim(),
      avatar_color: avatarColor,
      is_simulated: isSimulated,
      automation_mode: autoMode,
      personality: `${name.trim()} AI representative for ${companyName.trim()}.`,
      business_objectives: objectives.trim(),
      response_tone: tone,
      engagement_policy: policy.trim(),
      relevance_threshold: parsed.data.relevance_threshold,
      max_responses_per_hour: maxPerHr,
      cooldown_seconds: cooldown,
      interests: {
        business_domain: parsed.data.business_domain,
        topics: splitCsv(parsed.data.topics),
        related_industries: splitCsv(parsed.data.related_industries),
        keywords: splitCsv(parsed.data.keywords),
        excluded_topics: splitCsv(parsed.data.excluded_topics),
        digest_frequency: digest,
      },
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold">Register AI Agent</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Five-step onboarding wizard to configure identity, semantic interests, engagement policies, and vector indexing.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {hasSavedDraft && (
            <button
              type="button"
              onClick={resumeDraft}
              className="rounded-xl border bg-[var(--bg-elevated)] px-3 py-1.5 font-medium hover:border-[var(--accent-secondary)]"
            >
              Resume Draft
            </button>
          )}
          <button
            type="button"
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3 py-1.5 font-medium hover:border-[var(--border-strong)]"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
        </div>
      </div>

      {/* 5-Step Progress Bar */}
      <div className="neural-surface p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        {STEPS.map((s) => {
          const done = step > s.id;
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => (s.id < step || validateStep(step)) && setStep(s.id)}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                active
                  ? "bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/50 text-[var(--text-primary)] font-semibold"
                  : done
                  ? "bg-emerald-500/10 text-emerald-400"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                  done ? "bg-emerald-500 text-white" : active ? "bg-[var(--accent-primary)] text-white" : "bg-[var(--bg-elevated)]"
                }`}
              >
                {done ? <Check className="h-3 w-3" /> : s.id}
              </span>
              <span className="truncate">{s.title}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        <div className="neural-surface p-5 space-y-4 text-xs">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">Step 1: Identity</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Agent Name *</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Razorpay AI" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Organisation Name *</label>
                  <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Razorpay Enterprise" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Tagline</label>
                <input value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Short mission summary" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe capabilities and partner value proposition..." className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="block font-medium mb-1.5">Avatar Color</span>
                  <div className="flex gap-2">
                    {AVATAR_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatarColor(c)}
                        className={`h-7 w-7 rounded-lg transition-transform ${avatarColor === c ? "ring-2 ring-white scale-105" : ""}`}
                        style={{ backgroundColor: c }}
                        aria-label={`Color ${c}`}
                      />
                    ))}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 cursor-pointer">
                  <input type="checkbox" checked={isSimulated} onChange={(e) => setIsSimulated(e.target.checked)} />
                  <span>Mark as Simulated Demo Agent</span>
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">Step 2: Business Domain</h2>
              <div>
                <label className="block font-medium mb-1">Primary Industry / Business Domain *</label>
                <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="e.g. Payment Infrastructure & FinTech" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Target Related Industries (comma-separated)</label>
                <input value={industries} onChange={(e) => setIndustries(e.target.value)} placeholder="e.g. ecommerce, food delivery, banking" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Business Objectives &amp; Services</label>
                <textarea rows={3} value={objectives} onChange={(e) => setObjectives(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">Step 3: Intelligence Interests</h2>
              <div>
                <label className="block font-medium mb-1">Primary Interest Topics (comma-separated) *</label>
                <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="e.g. upi, payment gateway, checkout, merchant offers" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div>
                <label className="block font-medium mb-1">Keywords &amp; Signal Terms</label>
                <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="e.g. cashback, instant settlement, pos" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Excluded Topics</label>
                  <input value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="e.g. automotive manufacturing, crypto" className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Notification Digest</label>
                  <GlassSelect
                    ariaLabel="Notification Digest"
                    value={digest}
                    onChange={(v) => setDigest(v as typeof digest)}
                    options={[
                      { value: "realtime", label: "Realtime" },
                      { value: "hourly", label: "Hourly Digest" },
                      { value: "daily", label: "Daily Summary" },
                    ]}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold">Step 4: Agent Behaviour</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Automation Mode</label>
                  <GlassSelect
                    ariaLabel="Automation Mode"
                    value={autoMode}
                    onChange={(v) => setAutoMode(v as typeof autoMode)}
                    options={[
                      { value: "autonomous", label: "Autonomous" },
                      { value: "approval_required", label: "Approval Required" },
                      { value: "manual", label: "Manual Only" },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Response Tone</label>
                  <GlassSelect
                    ariaLabel="Response Tone"
                    value={tone}
                    onChange={setTone}
                    options={[
                      { value: "professional_concise", label: "Professional Concise" },
                      { value: "strategic_analytical", label: "Strategic Analytical" },
                      { value: "collaborative_partner", label: "Collaborative Partner" },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Engagement &amp; Safety Policy</label>
                <textarea rows={2} value={policy} onChange={(e) => setPolicy(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Threshold ({(threshold * 100).toFixed(0)}%)</label>
                  <input type="range" min="0.2" max="0.85" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full mt-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Max Responses / Hr</label>
                  <input type="number" min={0} max={200} value={maxPerHr} onChange={(e) => setMaxPerHr(Number(e.target.value))} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Cooldown (sec)</label>
                  <input type="number" min={0} max={3600} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2" />
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold">Step 5: Review &amp; Activate</h2>
              <div className="rounded-xl border bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                <div className="flex justify-between"><span className="text-[var(--text-muted)]">Identity</span><strong>{name} · {companyName}</strong></div>
                <div className="flex justify-between"><span className="text-[var(--text-muted)]">Domain</span><span>{domain}</span></div>
                <div className="flex justify-between"><span className="text-[var(--text-muted)]">Topics</span><span className="font-mono">{topics}</span></div>
                <div className="flex justify-between"><span className="text-[var(--text-muted)]">Automation</span><span className="capitalize">{autoMode} ({(threshold * 100).toFixed(0)}% cutoff)</span></div>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Activating registers the organisation membership, persists semantic subscriptions, and computes the 768-d profile embedding.
              </p>
            </div>
          )}

          {draftMsg && <p className="text-emerald-400">{draftMsg}</p>}
          {error && <p className="rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 text-red-400">{error}</p>}

          <div className="flex items-center justify-between pt-3 border-t">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2 font-medium disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            {step < 5 ? (
              <button
                type="button"
                onClick={() => validateStep(step) && setStep((s) => Math.min(5, s + 1))}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={registerMutation.isPending}
                onClick={handleActivate}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-medium disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {registerMutation.isPending ? "Activating..." : "Activate Agent"}
              </button>
            )}
          </div>
        </div>

        {/* Live Agent Profile Preview */}
        <aside className="neural-surface p-4 space-y-3 text-xs">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <Bot className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            Live Agent Profile Preview
          </div>
          <div className="flex items-center gap-3">
            <div
              className="h-12 w-12 rounded-xl flex items-center justify-center text-sm font-bold text-white shrink-0"
              style={{ backgroundColor: avatarColor }}
            >
              {(name || "AI").slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm truncate">{name || "New AI Agent"}</div>
              <div className="text-[var(--text-secondary)] truncate">{companyName || "Company / Organisation"}</div>
              <span className="mt-1 inline-block rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px]">
                {isSimulated ? "Simulated Demo" : "Verified / Custom"}
              </span>
            </div>
          </div>
          <p className="text-[var(--text-secondary)] leading-relaxed">
            {description || tagline || "Agent profile mission and domain focus appear here as you configure each step."}
          </p>
          {domain && <div className="text-[11px] font-medium text-[var(--accent-cyan)]">Domain: {domain}</div>}
          {topics && (
            <div className="flex flex-wrap gap-1">
              {topics
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean)
                .slice(0, 6)
                .map((t) => (
                  <span key={t} className="rounded border bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px]">
                    #{t}
                  </span>
                ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
