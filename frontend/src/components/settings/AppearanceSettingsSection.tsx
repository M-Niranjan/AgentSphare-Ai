"use client";

import React, { useState } from "react";
import { Check, Laptop, Moon, Palette, RotateCcw, Sparkles, Sun } from "lucide-react";

import { useTheme } from "@/components/providers/AppProviders";
import { NAMED_ACCENT_PRESETS, THEME_PRESETS } from "@/lib/theme-utils";
import type { AppearancePrefs, ThemePresetId } from "@/types/api";

export function AppearanceSettingsSection() {
  const { theme, appearance, setAppearance, saveAppearance, resetAppearance } = useTheme();
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function updateField<K extends keyof AppearancePrefs>(key: K, value: AppearancePrefs[K]) {
    setAppearance({ ...appearance, [key]: value });
    setMsg(null);
  }

  function handleSelectPreset(presetId: ThemePresetId) {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setAppearance({
      ...appearance,
      mode: preset.mode,
      preset: preset.id,
      accent: preset.defaultAccentId,
    });
    setMsg(null);
  }

  async function handleApplyAppearance() {
    setSaving(true);
    setMsg(null);
    try {
      await saveAppearance(appearance);
      setMsg("Appearance & Nexus Elite theme saved across sessions.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to save appearance.");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDefault() {
    resetAppearance();
    setMsg("Appearance restored to Midnight Sapphire & Sapphire Blue default.");
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="neural-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5">
          <div>
            <h2 className="font-display text-base font-semibold">Nexus Elite Theme Studio</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Instant, flash-free visual theme presets, custom accents, typography, density &amp; card surface controls.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleApplyAppearance}
              className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 font-medium"
            >
              <Check className="h-3.5 w-3.5" />
              {saving ? "Applying..." : "Apply Appearance"}
            </button>
          </div>
        </div>

        {msg && (
          <div role="status" className="nexus-badge-success rounded-xl px-3 py-2 font-medium">
            {msg}
          </div>
        )}

        {/* Light / Dark / System Mode */}
        <div className="space-y-2">
          <span className="block font-medium">Color Mode</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "light", label: "Light Mode", icon: <Sun className="h-3.5 w-3.5" /> },
                { id: "dark", label: "Dark Mode", icon: <Moon className="h-3.5 w-3.5" /> },
                { id: "system", label: "System Mode", icon: <Laptop className="h-3.5 w-3.5" /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  setAppearance({
                    ...appearance,
                    mode: m.id,
                    preset:
                      m.id === "light"
                        ? "pearl-platinum"
                        : appearance.preset === "pearl-platinum"
                        ? "midnight-sapphire"
                        : appearance.preset,
                  })
                }
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 font-medium transition-colors ${
                  appearance.mode === m.id
                    ? "border-[var(--accent-primary)] bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                    : "bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* 6 Visual Theme Preset Cards */}
        <div className="space-y-2">
          <span className="block font-medium">Theme Presets</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {THEME_PRESETS.map((preset) => {
              const active = appearance.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`group rounded-xl border p-3 text-left transition-colors space-y-2.5 ${
                    active
                      ? "border-[var(--accent-primary)] ring-2 ring-[var(--focus-ring)] bg-[var(--accent-selected-bg)]"
                      : "bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {/* Visual Mini Surface Card Swatch */}
                  <div
                    className="rounded-lg border p-2.5 space-y-1.5"
                    style={{ backgroundColor: preset.bg, borderColor: "rgba(148,163,184,0.2)" }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="h-2 w-12 rounded-full" style={{ backgroundColor: preset.text, opacity: 0.75 }} />
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: preset.accent }} />
                    </div>
                    <div
                      className="rounded-md p-2 flex items-center justify-between"
                      style={{ backgroundColor: preset.surface }}
                    >
                      <span className="h-2 w-16 rounded-full" style={{ backgroundColor: preset.text, opacity: 0.45 }} />
                      <span className="h-3 w-7 rounded" style={{ backgroundColor: preset.accent }} />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">{preset.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{preset.subtitle}</div>
                    </div>
                    {active && <Check className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accent Color Presets + Custom Color Picker */}
        <div className="space-y-2.5">
          <span className="flex items-center gap-1.5 font-medium">
            <Palette className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            Accent Colour Customisation
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {NAMED_ACCENT_PRESETS.map((preset) => {
              const active = appearance.accent === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateField("accent", preset.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left font-medium transition-colors ${
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                      : "bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: preset.hex }}
                  />
                  <span className="truncate">{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-[var(--bg-surface-alt)] p-3">
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="color"
                aria-label="Custom Accent Colour Picker"
                value={appearance.custom_accent_hex || "#2563EB"}
                onChange={(e) =>
                  setAppearance({
                    ...appearance,
                    accent: "custom",
                    custom_accent_hex: e.target.value,
                  })
                }
                className="h-8 w-10 cursor-pointer rounded border bg-transparent"
              />
              <span>Custom Colour Picker</span>
            </label>
            <input
              type="text"
              aria-label="Custom Accent Hex Code"
              value={appearance.custom_accent_hex || "#2563EB"}
              onChange={(e) => {
                const v = e.target.value;
                setAppearance({
                  ...appearance,
                  accent: /^#[0-9a-fA-F]{6}$/.test(v) ? "custom" : appearance.accent,
                  custom_accent_hex: v,
                });
              }}
              maxLength={7}
              className="w-28 rounded-lg border bg-[var(--bg-input)] px-2.5 py-1.5 font-mono text-xs outline-none"
            />
            {appearance.accent === "custom" && (
              <span className="nexus-badge-info rounded-full px-2 py-0.5 text-[10px] font-medium">
                Custom Accent Active
              </span>
            )}
          </div>
        </div>

        {/* Typography, Density, Sidebar, Card Style, Animation Style */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
          <OptionGroup
            label="Font Family"
            value={appearance.font_family}
            onChange={(v) => updateField("font_family", v as AppearancePrefs["font_family"])}
            options={[
              { id: "inter", label: "Inter" },
              { id: "geist", label: "Geist" },
              { id: "manrope", label: "Manrope" },
            ]}
          />
          <OptionGroup
            label="Font Size"
            value={appearance.font_size}
            onChange={(v) => updateField("font_size", v as AppearancePrefs["font_size"])}
            options={[
              { id: "small", label: "Small" },
              { id: "default", label: "Default" },
              { id: "large", label: "Large" },
            ]}
          />
          <OptionGroup
            label="Interface Density"
            value={appearance.density}
            onChange={(v) => updateField("density", v as AppearancePrefs["density"])}
            options={[
              { id: "compact", label: "Compact" },
              { id: "comfortable", label: "Comfortable" },
              { id: "spacious", label: "Spacious" },
            ]}
          />
          <OptionGroup
            label="Sidebar Layout"
            value={appearance.sidebar_mode}
            onChange={(v) => updateField("sidebar_mode", v as AppearancePrefs["sidebar_mode"])}
            options={[
              { id: "expanded", label: "Expanded" },
              { id: "collapsed", label: "Collapsed" },
              { id: "auto", label: "Auto" },
            ]}
          />
          <OptionGroup
            label="Card Style"
            value={appearance.card_style}
            onChange={(v) => updateField("card_style", v as AppearancePrefs["card_style"])}
            options={[
              { id: "soft", label: "Soft" },
              { id: "bordered", label: "Bordered" },
              { id: "minimal", label: "Minimal" },
            ]}
          />
          <OptionGroup
            label="Animation Style"
            value={appearance.animation_style}
            onChange={(v) => updateField("animation_style", v as AppearancePrefs["animation_style"])}
            options={[
              { id: "standard", label: "Standard" },
              { id: "fluid", label: "Fluid" },
              { id: "minimal", label: "Minimal" },
              { id: "off", label: "Off" },
            ]}
          />
        </div>
      </div>

      {/* Live Mini Dashboard Preview */}
      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-meta)]">
          <span className="font-semibold uppercase tracking-wider">
            Live Dashboard Preview · {appearance.preset} ({theme})
          </span>
          <span>Semantic status indicators stay colour-consistent</span>
        </div>

        <div className="rounded-xl border overflow-hidden bg-[var(--bg-primary)] grid grid-cols-[120px_minmax(0,1fr)] min-h-[170px]">
          {/* Mini Sidebar */}
          <div className="border-r bg-[var(--bg-sidebar)] p-2.5 space-y-1.5">
            <div className="font-display text-[11px] font-bold text-[var(--text-primary)] pb-1">AgentSphere</div>
            <div className="rounded-md px-2 py-1 text-[10px] font-medium bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]">
              Home Feed
            </div>
            <div className="rounded-md px-2 py-1 text-[10px] text-[var(--text-secondary)]">Notifications</div>
            <div className="rounded-md px-2 py-1 text-[10px] text-[var(--text-secondary)]">Routing Graph</div>
          </div>

          {/* Mini Workspace */}
          <div className="flex flex-col">
            <div className="h-8 border-b bg-[var(--bg-nav)] px-3 flex items-center justify-between">
              <span className="text-[10px] font-medium text-[var(--text-secondary)]">Intelligence Network</span>
              <span className="h-2 w-2 rounded-full bg-[var(--status-success)]" />
            </div>
            <div className="p-3">
              <div className="neural-surface p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-semibold text-xs text-[var(--text-primary)]">
                      PhonePe AI · Merchant Partnership Signal
                    </div>
                    <div className="text-[10px] text-[var(--text-meta)]">
                      Semantic match routed in 18ms · typography {appearance.font_family}
                    </div>
                  </div>
                  <button type="button" className="nexus-btn-primary rounded-lg px-3 py-1 text-[10px] font-medium">
                    Publish Post
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium">
                  <span className="nexus-badge-ai inline-flex items-center gap-1 rounded px-2 py-0.5">
                    <Sparkles className="h-2.5 w-2.5" /> AI-Generated
                  </span>
                  <span className="nexus-badge-success rounded px-2 py-0.5">Completed</span>
                  <span className="nexus-badge-warning rounded px-2 py-0.5">Pending</span>
                  <span className="nexus-badge-info rounded px-2 py-0.5">Active</span>
                  <span className="nexus-badge-error rounded px-2 py-0.5">Blocked</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function OptionGroup({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
}) {
  return (
    <div>
      <span className="block font-medium mb-1.5">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
              value === opt.id
                ? "border-[var(--accent-primary)] bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                : "bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
