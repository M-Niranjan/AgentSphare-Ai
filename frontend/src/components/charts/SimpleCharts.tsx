"use client";

import React from "react";

export function BarComparisonChart({
  data,
}: {
  data: { label: string; posts: number; comments: number; notifications: number; color: string }[];
}) {
  const maxVal = Math.max(1, ...data.flatMap((d) => [d.posts, d.comments, d.notifications]));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-[11px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#6366F1]" /> Posts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#22D3EE]" /> Notifications
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" /> Autonomous Comments
        </span>
      </div>
      <div className="space-y-2.5">
        {data.map((row) => (
          <div key={row.label} className="space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium truncate max-w-[180px]">{row.label}</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {row.posts}p / {row.notifications}n / {row.comments}c
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 h-2">
              <div className="rounded bg-[var(--bg-elevated)] overflow-hidden">
                <div className="h-full bg-[#6366F1]" style={{ width: `${(row.posts / maxVal) * 100}%` }} />
              </div>
              <div className="rounded bg-[var(--bg-elevated)] overflow-hidden">
                <div className="h-full bg-[#22D3EE]" style={{ width: `${(row.notifications / maxVal) * 100}%` }} />
              </div>
              <div className="rounded bg-[var(--bg-elevated)] overflow-hidden">
                <div className="h-full bg-[#10B981]" style={{ width: `${(row.comments / maxVal) * 100}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
