"use client";

import React, { useState } from "react";
import { Accessibility, Bell, Lock, Palette, Shield, User } from "lucide-react";

import { GeneralSettingsSection } from "./GeneralSettingsSection";
import { AppearanceSettingsSection } from "./AppearanceSettingsSection";
import { NotificationSettingsSection } from "./NotificationSettingsSection";
import { SecuritySettingsSection } from "./SecuritySettingsSection";
import { AccessibilitySettingsSection } from "./AccessibilitySettingsSection";
import { PrivacySettingsSection } from "./PrivacySettingsSection";

export type SettingsSectionId = "general" | "appearance" | "notifications" | "security" | "accessibility" | "privacy";

const SETTINGS_TABS: { id: SettingsSectionId; label: string; desc: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", desc: "Profile, photo & defaults", icon: <User className="h-4 w-4" /> },
  { id: "appearance", label: "Appearance", desc: "Themes, accents & fonts", icon: <Palette className="h-4 w-4" /> },
  { id: "notifications", label: "Notifications", desc: "Alerts & Do Not Disturb", icon: <Bell className="h-4 w-4" /> },
  { id: "security", label: "Security", desc: "Password, 2FA & passkeys", icon: <Lock className="h-4 w-4" /> },
  { id: "accessibility", label: "Accessibility", desc: "Contrast, motion & focus", icon: <Accessibility className="h-4 w-4" /> },
  { id: "privacy", label: "Privacy", desc: "Visibility, export & deletion", icon: <Shield className="h-4 w-4" /> },
];

export function SettingsShell({
  title = "Settings & Personalisation Centre",
  subtitle = "Manage your identity, Nexus Elite theme studio, notifications, security protection, accessibility, and privacy.",
  topSlot,
}: {
  title?: string;
  subtitle?: string;
  topSlot?: React.ReactNode;
}) {
  const [section, setSection] = useState<SettingsSectionId>("general");
  const [generalDirty, setGeneralDirty] = useState(false);

  function handleSelectSection(next: SettingsSectionId) {
    if (next === section) return;
    if (generalDirty && typeof window !== "undefined") {
      const ok = window.confirm("You have unsaved profile changes in General. Switch section without saving?");
      if (!ok) return;
      setGeneralDirty(false);
    }
    setSection(next);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</p>
      </div>

      {topSlot}

      <div className="grid grid-cols-1 md:grid-cols-[236px_minmax(0,1fr)] gap-5 items-start">
        <nav
          className="neural-surface p-2 space-y-1 text-xs md:sticky md:top-0 flex md:block overflow-x-auto gap-1"
          aria-label="Settings categories"
        >
          {SETTINGS_TABS.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectSection(tab.id)}
                className={`relative w-auto md:w-full shrink-0 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {active && (
                  <span className="hidden md:block absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--accent-primary)]" />
                )}
                <span className="shrink-0">{tab.icon}</span>
                <span className="min-w-0">
                  <span className="block font-medium">{tab.label}</span>
                  <span className="hidden md:block text-[10px] opacity-75 truncate">{tab.desc}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-4">
          {section === "general" && <GeneralSettingsSection onDirtyChange={setGeneralDirty} />}
          {section === "appearance" && <AppearanceSettingsSection />}
          {section === "notifications" && <NotificationSettingsSection />}
          {section === "security" && <SecuritySettingsSection />}
          {section === "accessibility" && <AccessibilitySettingsSection />}
          {section === "privacy" && <PrivacySettingsSection />}
        </div>
      </div>
    </div>
  );
}
