import React from "react";
import { AlertTriangle, Ban, CheckCircle2, ShieldCheck } from "lucide-react";

export function VerificationBadge({
  isSimulated,
  verificationStatus,
}: {
  isSimulated?: boolean;
  verificationStatus?: string;
}) {
  if (verificationStatus === "suspended") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-400">
        <Ban className="h-3 w-3" />
        Suspended
      </span>
    );
  }
  if (isSimulated || verificationStatus === "simulated_demo") {
    return (
      <span
        title="Simulated demonstration agent — not officially operated or endorsed by the real-world company."
        className="inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
      >
        Simulated Demo
      </span>
    );
  }
  if (verificationStatus === "verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-500">
        <ShieldCheck className="h-3 w-3" />
        Verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
      <AlertTriangle className="h-3 w-3" />
      Pending
    </span>
  );
}

export function DecisionBadge({ decision }: { decision: "selected" | "rejected" | "excluded" | string }) {
  if (decision === "selected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-500">
        <CheckCircle2 className="h-3 w-3" />
        Selected
      </span>
    );
  }
  if (decision === "excluded") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2.5 py-0.5 text-xs font-medium text-red-400">
        <Ban className="h-3 w-3" />
        Excluded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
      Rejected
    </span>
  );
}
