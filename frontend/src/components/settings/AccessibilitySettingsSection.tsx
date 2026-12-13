"use client";

import React, { useState } from "react";
import { Accessibility, RotateCcw } from "lucide-react";

import { useTheme } from "@/components/providers/AppProviders";
import { DEFAULT_ACCESSIBILITY_PREFS } from "@/lib/theme-utils";
import type { AccessibilityPrefs } from "@/types/api";

export function AccessibilitySettingsSection() {
  const { accessibility, setAccessibility } = useTheme();
  const [msg, setMsg] = useState<string | null>(null);

  async function updateAx(patch: Partial<AccessibilityPrefs>, label: string) {
    const next = { ...accessibility, ...patch };
    try {
      await setAccessibility(next, true);
      setMsg(`${label} saved across sessions.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to save accessibility setting.");
    }
  }

  async function handleReset() {
    await setAccessibility(DEFAULT_ACCESSIBILITY_PREFS, true);
    setMsg("Accessibility preferences reset to default.");
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="neural-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <Accessibility className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h2 className="font-display text-base font-semibold">Accessibility &amp; Inclusive Experience</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                WCAG AA contrast, keyboard navigation clarity, chart colour safety &amp; motion sensitivity controls.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Accessibility Settings
          </button>
        </div>

        {msg && (
          <div role="status" className="nexus-badge-success rounded-xl px-3 py-2 font-medium">
            {msg}
          </div>
        )}

        {/* Text Size */}
        <div className="space-y-2">
          <span className="block font-medium">Text Size Adjustment</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "small", label: "Small (14px)" },
                { id: "default", label: "Default (16px)" },
                { id: "large", label: "Large (17.5px)" },
              ] as const
            ).map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => void updateAx({ text_size: sz.id }, "Text size")}
                className={`rounded-xl border px-4 py-2 font-medium transition-colors ${
                  accessibility.text_size === sz.id
                    ? "border-[var(--accent-primary)] bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                    : "bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <AxToggle
            title="High Contrast Mode"
            desc="Strengthen border dividers and raise text-to-surface contrast above WCAG AA."
            checked={accessibility.high_contrast}
            onChange={(v) => void updateAx({ high_contrast: v }, "High contrast")}
          />
          <AxToggle
            title="Reduce Motion"
            desc="Minimize page, dialog, and routing transitions across the entire workspace."
            checked={accessibility.reduce_motion}
            onChange={(v) => void updateAx({ reduce_motion: v }, "Reduced motion")}
          />
          <AxToggle
            title="Disable Decorative Animations"
            desc="Stop pulsing status indicators and ambient motion while keeping core UI responsive."
            checked={accessibility.disable_decorative_animations}
            onChange={(v) => void updateAx({ disable_decorative_animations: v }, "Decorative animation setting")}
          />
          <AxToggle
            title="Enhanced Keyboard Focus"
            desc="Display high-visibility 3px focus halos when navigating with Tab, Shift+Tab, and Enter."
            checked={accessibility.enhanced_focus}
            onChange={(v) => void updateAx({ enhanced_focus: v }, "Enhanced keyboard focus")}
          />
          <AxToggle
            title="Larger Touch Targets"
            desc="Enforce minimum 38px control heights across buttons, inputs, and interactive links."
            checked={accessibility.larger_touch_targets}
            onChange={(v) => void updateAx({ larger_touch_targets: v }, "Larger touch targets")}
          />
          <AxToggle
            title="Accessible Chart Colour Palette"
            desc="Switch dashboard & routing charts to the Okabe-Ito colour-vision-deficiency safe palette."
            checked={accessibility.accessible_charts}
            onChange={(v) => void updateAx({ accessible_charts: v }, "Accessible chart palette")}
          />
          <AxToggle
            title="Notification Audio Chime"
            desc="Play a gentle acoustic tone for incoming high-relevance alerts when sound is permitted."
            checked={accessibility.notification_sound}
            onChange={(v) => void updateAx({ notification_sound: v }, "Notification audio preference")}
          />
        </div>
      </div>
    </div>
  );
}

function AxToggle({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 rounded-xl border bg-[var(--bg-surface-alt)] p-3.5 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors">
      <div>
        <div className="font-medium text-[var(--text-primary)]">{title}</div>
        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{desc}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--accent-primary)] shrink-0"
      />
    </label>
  );
}
