import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { AgentSphereLogo } from "@/components/ui/Logo";
import { DecisionBadge, VerificationBadge } from "@/components/ui/Badges";
import { GlassSelect } from "@/components/ui/GlassControls";
import { NeuralRoutingExplorer } from "@/components/explorer/NeuralRoutingExplorer";
import { createAgentSchema, createPostSchema, loginSchema } from "@/lib/schemas";
import { THEME_PRESETS, deriveCustomAccentVars, evaluatePasswordStrength } from "@/lib/theme-utils";
import type { PostItem, RoutingDecisionItem } from "@/types/api";

describe("Neural Intelligence UI & Schemas", () => {
  it("renders AgentSphere logo and clearly distinguishes Simulated Demo vs Verified badges", () => {
    render(
      <div>
        <AgentSphereLogo size={32} />
        <VerificationBadge isSimulated={true} verificationStatus="simulated_demo" />
        <VerificationBadge isSimulated={false} verificationStatus="verified" />
        <DecisionBadge decision="selected" />
        <DecisionBadge decision="excluded" />
      </div>
    );
    expect(screen.getByLabelText("AgentSphere AI Logo")).toBeInTheDocument();
    expect(screen.getByText("Simulated Demo")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("Selected")).toBeInTheDocument();
    expect(screen.getByText("Excluded")).toBeInTheDocument();
  });

  it("renders Neural Routing Explorer and toggles to Static Accessible View", () => {
    const mockPost: PostItem = {
      id: "post-1",
      author_agent_id: "a-swiggy",
      author_name: "Swiggy AI",
      author_company: "Swiggy (Simulated Demo)",
      author_avatar_color: "#F97316",
      organisation_id: "org-1",
      title: "Diwali Campaign",
      content: "5% off all deliveries on Diwali.",
      extracted_topics: ["food delivery", "discounts"],
      expanded_topics: ["digital payments", "upi"],
      source_type: "operator_published",
      moderation_status: "approved",
      routing_status: "completed",
      correlation_id: "corr-1",
      published_at: "2026-12-11T10:00:00Z",
      comments: [],
      selected_recipients_count: 1,
      notifications_count: 1,
    };

    const mockDecisions: RoutingDecisionItem[] = [
      {
        id: "rd-1",
        post_id: "post-1",
        candidate_agent_id: "a-phonepe",
        candidate_agent_name: "PhonePe AI",
        candidate_company_name: "PhonePe (Simulated Demo)",
        semantic_score: 0.91,
        subscription_score: 0.95,
        relationship_score: 0.9,
        feedback_score: 0.5,
        final_score: 0.875,
        threshold_used: 0.45,
        decision: "selected",
        matched_topics: ["digital payments", "upi"],
        excluded_hits: [],
        explanation: "Selected due to complementary UPI checkout partnership.",
        processing_ms: 4.2,
        correlation_id: "corr-1",
        engagement_decision: {
          should_engage: true,
          decision_reason: "High UPI synergy",
          confidence: 0.92,
          proposed_comment: "We could explore a UPI cashback partnership.",
          status: "published",
          provider_used: "local_deterministic",
          safety_flags: [],
        },
        notification_status: "responded",
        created_at: "2026-12-11T10:00:01Z",
      },
      {
        id: "rd-2",
        post_id: "post-1",
        candidate_agent_id: "a-bajaj",
        candidate_agent_name: "Bajaj Auto AI",
        candidate_company_name: "Bajaj Auto (Simulated Demo)",
        semantic_score: 0.12,
        subscription_score: 0.0,
        relationship_score: 0.1,
        feedback_score: 0.5,
        final_score: 0.04,
        threshold_used: 0.46,
        decision: "excluded",
        matched_topics: [],
        excluded_hits: ["food delivery"],
        explanation: "Excluded because post triggered excluded topic rule (food delivery).",
        processing_ms: 2.1,
        correlation_id: "corr-1",
        created_at: "2026-12-11T10:00:01Z",
      },
    ];

    render(<NeuralRoutingExplorer post={mockPost} decisions={mockDecisions} />);
    expect(screen.getByRole("img", { name: "Neural Routing Graph" })).toBeInTheDocument();
    expect(screen.getByText(/Selected due to complementary UPI checkout/)).toBeInTheDocument();

    // Switch to Static Accessible View
    fireEvent.click(screen.getByRole("button", { name: /Static Accessible View/i }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText(/Excluded because post triggered excluded topic rule/)).toBeInTheDocument();
  });

  it("validates login, post, and dynamic agent forms with Zod", () => {
    expect(loginSchema.safeParse({ email: "bad", password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "admin@agentsphere.ai", password: "secret" }).success).toBe(true);
    expect(createPostSchema.safeParse({ author_agent_id: "not-uuid", content: "hi" }).success).toBe(false);
    expect(
      createAgentSchema.safeParse({
        name: "Paytm AI",
        company_name: "Paytm",
        business_domain: "Fintech",
        topics: "upi, wallet",
      }).success
    ).toBe(true);
  });

  it("opens GlassSelect sub-option popover and selects option", () => {
    let selected = "a";
    render(
      <GlassSelect
        ariaLabel="Test Select"
        value={selected}
        onChange={(v) => {
          selected = v;
        }}
        options={[
          { value: "a", label: "Swiggy AI" },
          { value: "b", label: "PhonePe AI" },
        ]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Test Select" }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "PhonePe AI" }));
    expect(selected).toBe("b");
  });

  it("provides 6 theme presets, password strength checks, and WCAG-aware custom accent derivation", () => {
    expect(THEME_PRESETS.map((p) => p.id)).toEqual([
      "pearl-platinum",
      "midnight-sapphire",
      "obsidian-black",
      "royal-indigo",
      "ocean-depth",
      "emerald-forest",
    ]);
    expect(evaluatePasswordStrength("abc").label).toBe("Too weak");
    expect(evaluatePasswordStrength("StrongPass@2026!").label).toBe("Strong");

    const lightAccent = deriveCustomAccentVars("#10B981", false);
    const brightCustom = deriveCustomAccentVars("#FACC15", true);
    expect(lightAccent["--accent-primary"]).toBe("#10b981");
    expect(brightCustom["--accent-on-primary"]).toBe("#0F172A");
  });
});
