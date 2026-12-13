"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import { signOutFirebase } from "@/lib/firebase";
import {
  DEFAULT_ACCESSIBILITY_PREFS,
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PRIVACY_PREFS,
  NAMED_ACCENT_PRESETS,
  THEME_PRESETS,
  deriveCustomAccentVars,
  playNotificationChime,
} from "@/lib/theme-utils";
import type {
  AccessibilityPrefs,
  Agent,
  AppearancePrefs,
  NotificationPrefs,
  PrivacyPrefs,
  UserProfile,
} from "@/types/api";

export type ThemeMode = "dark" | "light" | "system";
export type AccentMode =
  | "sapphire"
  | "indigo"
  | "violet"
  | "emerald"
  | "teal"
  | "amber"
  | "rose"
  | "crimson"
  | "custom";
export type DensityMode = "compact" | "comfortable" | "spacious";

export const ACCENT_PRESETS = NAMED_ACCENT_PRESETS;

function normalizeAccent(raw: string | null): AccentMode {
  if (raw === "blue") return "sapphire";
  if (raw === "cyan") return "teal";
  if (raw === "custom") return "custom";
  if (raw && NAMED_ACCENT_PRESETS.some((p) => p.id === raw)) return raw as AccentMode;
  return "sapphire";
}

interface ServerPreferencesResponse {
  theme: ThemeMode;
  sidebar_collapsed: boolean;
  reduced_motion: boolean;
  default_agent_id?: string | null;
  notification_prefs?: Partial<NotificationPrefs>;
  appearance_prefs?: Partial<AppearancePrefs>;
  accessibility_prefs?: Partial<AccessibilityPrefs>;
  privacy_prefs?: Partial<PrivacyPrefs>;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  loginWithToken: (token: string, user: UserProfile) => void;
  updateUserProfileState: (user: UserProfile) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

interface ThemeContextValue {
  theme: "dark" | "light";
  themePreference: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  accent: AccentMode;
  setAccent: (accent: AccentMode, customHex?: string) => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  appearance: AppearancePrefs;
  setAppearance: (next: AppearancePrefs) => void;
  saveAppearance: (next: AppearancePrefs) => Promise<void>;
  resetAppearance: () => void;
  accessibility: AccessibilityPrefs;
  setAccessibility: (next: AccessibilityPrefs, persist?: boolean) => Promise<void>;
  notificationPrefs: NotificationPrefs;
  setNotificationPrefs: (next: NotificationPrefs, persist?: boolean) => Promise<void>;
  privacyPrefs: PrivacyPrefs;
  setPrivacyPrefs: (next: PrivacyPrefs, persist?: boolean) => Promise<void>;
  clearLocalCacheSafely: () => void;
  dispatchAlertFeedback: (
    title: string,
    body: string,
    category?: keyof NotificationPrefs["categories"],
    criticalSecurity?: boolean
  ) => void;
}

interface ActiveAgentContextValue {
  activeAgentId: string | null;
  setActiveAgentId: (id: string | null) => void;
  agents: Agent[];
  setAgents: (agents: Agent[]) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ThemeContext = createContext<ThemeContextValue | null>(null);
const ActiveAgentContext = createContext<ActiveAgentContextValue | null>(null);

const CUSTOM_CSS_KEYS = [
  "--accent-primary",
  "--accent-primary-hover",
  "--accent-secondary",
  "--accent-highlight",
  "--accent-selected-bg",
  "--accent-selected-fg",
  "--accent-on-primary",
  "--focus-ring",
];

function applyDomAppearanceAndAccessibility(ap: AppearancePrefs, ax: AccessibilityPrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  let actual: "dark" | "light" = ap.mode === "light" ? "light" : "dark";
  if (ap.mode === "system" && typeof window !== "undefined") {
    actual = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  root.classList.toggle("dark", actual === "dark");
  const effectivePreset =
    actual === "light"
      ? "pearl-platinum"
      : ap.preset === "pearl-platinum"
      ? "midnight-sapphire"
      : ap.preset;
  root.dataset.preset = effectivePreset;

  const cleanAccent = normalizeAccent(ap.accent);
  if (cleanAccent === "sapphire") {
    delete root.dataset.accent;
    CUSTOM_CSS_KEYS.forEach((k) => root.style.removeProperty(k));
    if (typeof window !== "undefined") window.localStorage.removeItem("agentsphere_custom_accent_vars");
  } else if (cleanAccent === "custom") {
    root.dataset.accent = "custom";
    const vars = deriveCustomAccentVars(ap.custom_accent_hex || "#2563EB", actual === "dark");
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_custom_accent_vars", JSON.stringify(vars));
    }
  } else {
    root.dataset.accent = cleanAccent;
    CUSTOM_CSS_KEYS.forEach((k) => root.style.removeProperty(k));
    if (typeof window !== "undefined") window.localStorage.removeItem("agentsphere_custom_accent_vars");
  }

  root.dataset.font = ap.font_family;
  root.dataset.fontSize = ax.text_size !== "default" ? ax.text_size : ap.font_size;
  root.dataset.density = ap.density;
  root.dataset.cardStyle = ap.card_style;
  root.dataset.animation = ap.animation_style;

  const motionReduced = ax.reduce_motion || ap.animation_style === "off";
  root.dataset.reducedMotion = String(motionReduced);
  root.dataset.highContrast = String(ax.high_contrast);
  root.dataset.enhancedFocus = String(ax.enhanced_focus);
  root.dataset.largeTargets = String(ax.larger_touch_targets);
  root.dataset.accessibleCharts = String(ax.accessible_charts);
  root.dataset.disableDecorative = String(ax.disable_decorative_animations);

  if (typeof window !== "undefined") {
    window.localStorage.setItem("agentsphere_theme", ap.mode);
    window.localStorage.setItem("agentsphere_accent", cleanAccent);
    window.localStorage.setItem("agentsphere_density", ap.density);
    window.localStorage.setItem("agentsphere_reduced_motion", String(motionReduced));
    window.localStorage.setItem("agentsphere_appearance", JSON.stringify(ap));
    window.localStorage.setItem("agentsphere_accessibility", JSON.stringify(ax));
  }
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [appearance, setAppearanceState] = useState<AppearancePrefs>(DEFAULT_APPEARANCE_PREFS);
  const [accessibility, setAccessibilityState] = useState<AccessibilityPrefs>(DEFAULT_ACCESSIBILITY_PREFS);
  const [notificationPrefs, setNotificationPrefsState] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [privacyPrefs, setPrivacyPrefsState] = useState<PrivacyPrefs>(DEFAULT_PRIVACY_PREFS);
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const [activeAgentId, setActiveAgentIdState] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);

  const syncDom = useCallback((ap: AppearancePrefs, ax: AccessibilityPrefs) => {
    applyDomAppearanceAndAccessibility(ap, ax);
    let actual: "dark" | "light" = ap.mode === "light" ? "light" : "dark";
    if (ap.mode === "system" && typeof window !== "undefined") {
      actual = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    setResolvedTheme(actual);
  }, []);

  const setAppearance = useCallback(
    (next: AppearancePrefs) => {
      setAppearanceState(next);
      syncDom(next, accessibility);
    },
    [accessibility, syncDom]
  );

  const saveAppearance = useCallback(
    async (next: AppearancePrefs) => {
      setAppearanceState(next);
      syncDom(next, accessibility);
      if (getStoredToken()) {
        await apiFetch("/auth/preferences", {
          method: "PUT",
          body: JSON.stringify({
            theme: next.mode,
            sidebar_collapsed: next.sidebar_mode === "collapsed",
            appearance_prefs: next,
          }),
        });
      }
    },
    [accessibility, syncDom]
  );

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      const nextPreset =
        mode === "light"
          ? "pearl-platinum"
          : appearance.preset === "pearl-platinum"
          ? "midnight-sapphire"
          : appearance.preset;
      const next: AppearancePrefs = { ...appearance, mode, preset: nextPreset };
      setAppearanceState(next);
      syncDom(next, accessibility);
    },
    [appearance, accessibility, syncDom]
  );

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const setAccent = useCallback(
    (val: AccentMode, customHex?: string) => {
      const next: AppearancePrefs = {
        ...appearance,
        accent: normalizeAccent(val),
        custom_accent_hex: customHex || appearance.custom_accent_hex,
      };
      setAppearanceState(next);
      syncDom(next, accessibility);
    },
    [appearance, accessibility, syncDom]
  );

  const setDensity = useCallback(
    (val: DensityMode) => {
      const next: AppearancePrefs = { ...appearance, density: val };
      setAppearanceState(next);
      syncDom(next, accessibility);
    },
    [appearance, accessibility, syncDom]
  );

  const setReducedMotion = useCallback(
    (val: boolean) => {
      const nextAx: AccessibilityPrefs = { ...accessibility, reduce_motion: val };
      setAccessibilityState(nextAx);
      syncDom(appearance, nextAx);
    },
    [appearance, accessibility, syncDom]
  );

  const resetAppearance = useCallback(() => {
    setAppearanceState(DEFAULT_APPEARANCE_PREFS);
    syncDom(DEFAULT_APPEARANCE_PREFS, accessibility);
  }, [accessibility, syncDom]);

  const setAccessibility = useCallback(
    async (next: AccessibilityPrefs, persist = true) => {
      setAccessibilityState(next);
      syncDom(appearance, next);
      if (persist && getStoredToken()) {
        await apiFetch("/auth/preferences", {
          method: "PUT",
          body: JSON.stringify({
            reduced_motion: next.reduce_motion,
            accessibility_prefs: next,
          }),
        });
      }
    },
    [appearance, syncDom]
  );

  const setNotificationPrefs = useCallback(async (next: NotificationPrefs, persist = true) => {
    const merged: NotificationPrefs = {
      ...next,
      realtime_toasts: next.channels.in_app,
      sound: next.channels.sound,
    };
    setNotificationPrefsState(merged);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_notification_prefs", JSON.stringify(merged));
    }
    if (persist && getStoredToken()) {
      await apiFetch("/auth/preferences", {
        method: "PUT",
        body: JSON.stringify({ notification_prefs: merged }),
      });
    }
  }, []);

  const setPrivacyPrefs = useCallback(async (next: PrivacyPrefs, persist = true) => {
    setPrivacyPrefsState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_privacy_prefs", JSON.stringify(next));
    }
    if (persist && getStoredToken()) {
      await apiFetch("/auth/preferences", {
        method: "PUT",
        body: JSON.stringify({ privacy_prefs: next }),
      });
    }
  }, []);

  const clearLocalCacheSafely = useCallback(() => {
    queryClient.clear();
    if (typeof window !== "undefined") {
      const preserveKeys = new Set([
        "agentsphere_access_token",
        "agentsphere_theme",
        "agentsphere_accent",
        "agentsphere_density",
        "agentsphere_reduced_motion",
        "agentsphere_appearance",
        "agentsphere_accessibility",
      ]);
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith("agentsphere_") && !preserveKeys.has(key)) {
          window.localStorage.removeItem(key);
        }
      }
    }
  }, [queryClient]);

  const dispatchAlertFeedback = useCallback(
    (
      title: string,
      body: string,
      category?: keyof NotificationPrefs["categories"],
      criticalSecurity = false
    ) => {
      if (category && !notificationPrefs.categories[category]) return;
      if (notificationPrefs.dnd.enabled && !(criticalSecurity && notificationPrefs.dnd.allow_critical_security)) {
        const now = new Date();
        const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const { start, end } = notificationPrefs.dnd;
        const inWindow = start <= end ? hhmm >= start && hhmm <= end : hhmm >= start || hhmm <= end;
        if (inWindow) return;
      }
      if (notificationPrefs.channels.sound || accessibility.notification_sound) {
        playNotificationChime();
      }
      if (
        notificationPrefs.channels.browser &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        try {
          new window.Notification(title, { body });
        } catch {
          // Ignore environments disallowing Notification constructor
        }
      }
    },
    [notificationPrefs, accessibility.notification_sound]
  );

  const setActiveAgentId = useCallback((id: string | null) => {
    setActiveAgentIdState(id);
    if (typeof window !== "undefined" && id) {
      window.localStorage.setItem("agentsphere_active_agent", id);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<UserProfile>("/auth/me");
      setUser(me);
      apiFetch<ServerPreferencesResponse>("/auth/preferences")
        .then((prefs) => {
          const hasLocalAp = typeof window !== "undefined" && Boolean(window.localStorage.getItem("agentsphere_appearance"));
          const mergedAp: AppearancePrefs = {
            ...DEFAULT_APPEARANCE_PREFS,
            ...(prefs.appearance_prefs || {}),
            mode: (prefs.appearance_prefs?.mode || prefs.theme || DEFAULT_APPEARANCE_PREFS.mode) as ThemeMode,
          };
          const mergedAx: AccessibilityPrefs = {
            ...DEFAULT_ACCESSIBILITY_PREFS,
            ...(prefs.accessibility_prefs || {}),
            reduce_motion: prefs.accessibility_prefs?.reduce_motion ?? Boolean(prefs.reduced_motion),
          };
          if (!hasLocalAp && prefs.appearance_prefs && Object.keys(prefs.appearance_prefs).length > 0) {
            setAppearanceState(mergedAp);
            setAccessibilityState(mergedAx);
            syncDom(mergedAp, mergedAx);
          } else if (prefs.accessibility_prefs && Object.keys(prefs.accessibility_prefs).length > 0) {
            setAccessibilityState(mergedAx);
          }
          if (prefs.notification_prefs) {
            setNotificationPrefsState({
              ...DEFAULT_NOTIFICATION_PREFS,
              ...prefs.notification_prefs,
              categories: { ...DEFAULT_NOTIFICATION_PREFS.categories, ...(prefs.notification_prefs.categories || {}) },
              channels: { ...DEFAULT_NOTIFICATION_PREFS.channels, ...(prefs.notification_prefs.channels || {}) },
              dnd: { ...DEFAULT_NOTIFICATION_PREFS.dnd, ...(prefs.notification_prefs.dnd || {}) },
            });
          }
          if (prefs.privacy_prefs) {
            setPrivacyPrefsState({ ...DEFAULT_PRIVACY_PREFS, ...prefs.privacy_prefs });
          }
          if (prefs.default_agent_id) {
            setActiveAgentIdState((prev) => prev || prefs.default_agent_id || null);
          }
        })
        .catch(() => {});
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [syncDom]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      let ap = DEFAULT_APPEARANCE_PREFS;
      try {
        const rawAp = window.localStorage.getItem("agentsphere_appearance");
        if (rawAp) ap = { ...DEFAULT_APPEARANCE_PREFS, ...JSON.parse(rawAp) };
        else {
          const savedTheme = (window.localStorage.getItem("agentsphere_theme") as ThemeMode) || "dark";
          const savedAccent = normalizeAccent(window.localStorage.getItem("agentsphere_accent"));
          const savedDensity = (window.localStorage.getItem("agentsphere_density") as DensityMode) || "comfortable";
          ap = {
            ...DEFAULT_APPEARANCE_PREFS,
            mode: savedTheme,
            preset: savedTheme === "light" ? "pearl-platinum" : "midnight-sapphire",
            accent: savedAccent,
            density: savedDensity,
          };
        }
      } catch {}

      let ax = DEFAULT_ACCESSIBILITY_PREFS;
      try {
        const rawAx = window.localStorage.getItem("agentsphere_accessibility");
        if (rawAx) ax = { ...DEFAULT_ACCESSIBILITY_PREFS, ...JSON.parse(rawAx) };
        else ax = { ...DEFAULT_ACCESSIBILITY_PREFS, reduce_motion: window.localStorage.getItem("agentsphere_reduced_motion") === "true" };
      } catch {}

      setAppearanceState(ap);
      setAccessibilityState(ax);
      syncDom(ap, ax);

      const savedAgent = window.localStorage.getItem("agentsphere_active_agent");
      if (savedAgent) setActiveAgentIdState(savedAgent);
    }
    void refreshUser();
  }, [refreshUser, syncDom]);

  useEffect(() => {
    if (typeof window === "undefined" || appearance.mode !== "system") return;
    const mql = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => syncDom(appearance, accessibility);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [appearance, accessibility, syncDom]);

  const loginWithToken = useCallback(
    (token: string, profile: UserProfile) => {
      setStoredToken(token);
      setUser(profile);
      setLoading(false);
      queryClient.clear();
      void refreshUser();
    },
    [queryClient, refreshUser]
  );

  const updateUserProfileState = useCallback((profile: UserProfile) => {
    setUser(profile);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setActiveAgentIdState(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("agentsphere_active_agent");
    }
    void queryClient.cancelQueries();
    queryClient.clear();
    void signOutFirebase();
  }, [queryClient]);

  // Keep THEME_PRESETS import referenced cleanly for tree-shaken safety
  void THEME_PRESETS;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider
        value={{
          theme: resolvedTheme,
          themePreference: appearance.mode,
          setTheme,
          toggleTheme,
          accent: normalizeAccent(appearance.accent),
          setAccent,
          density: appearance.density,
          setDensity,
          reducedMotion: accessibility.reduce_motion,
          setReducedMotion,
          appearance,
          setAppearance,
          saveAppearance,
          resetAppearance,
          accessibility,
          setAccessibility,
          notificationPrefs,
          setNotificationPrefs,
          privacyPrefs,
          setPrivacyPrefs,
          clearLocalCacheSafely,
          dispatchAlertFeedback,
        }}
      >
        <AuthContext.Provider value={{ user, loading, loginWithToken, updateUserProfileState, logout, refreshUser }}>
          <ActiveAgentContext.Provider value={{ activeAgentId, setActiveAgentId, agents, setAgents }}>
            {children}
          </ActiveAgentContext.Provider>
        </AuthContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AppProviders");
  return ctx;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside AppProviders");
  return ctx;
}

export function useActiveAgent() {
  const ctx = useContext(ActiveAgentContext);
  if (!ctx) throw new Error("useActiveAgent must be used inside AppProviders");
  return ctx;
}
