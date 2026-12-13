"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import { signOutFirebase } from "@/lib/firebase";
import type { Agent, UserProfile } from "@/types/api";

type ThemeMode = "dark" | "light" | "system";
type AccentMode = "blue" | "indigo" | "cyan";
type DensityMode = "comfortable" | "compact";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  loginWithToken: (token: string, user: UserProfile) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

interface ThemeContextValue {
  theme: "dark" | "light";
  themePreference: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  accent: AccentMode;
  setAccent: (accent: AccentMode) => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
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
  const [themePreference, setThemePreference] = useState<ThemeMode>("dark");
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const [accent, setAccentState] = useState<AccentMode>("blue");
  const [density, setDensityState] = useState<DensityMode>("comfortable");
  const [reducedMotion, setReducedMotionState] = useState(false);
  const [activeAgentId, setActiveAgentIdState] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);

  const applyTheme = useCallback((mode: ThemeMode) => {
    setThemePreference(mode);
    let actual: "dark" | "light" = mode === "light" ? "light" : "dark";
    if (mode === "system" && typeof window !== "undefined") {
      actual = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    setResolvedTheme(actual);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", actual === "dark");
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_theme", mode);
    }
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      applyTheme(mode);
      if (getStoredToken()) {
        apiFetch("/auth/preferences", {
          method: "PUT",
          body: JSON.stringify({ theme: mode }),
        }).catch(() => {});
      }
    },
    [applyTheme]
  );

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const setAccent = useCallback((val: AccentMode) => {
    setAccentState(val);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.accent = val;
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_accent", val);
    }
  }, []);

  const setDensity = useCallback((val: DensityMode) => {
    setDensityState(val);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.density = val;
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_density", val);
    }
  }, []);

  const setReducedMotion = useCallback((val: boolean) => {
    setReducedMotionState(val);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.reducedMotion = String(val);
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("agentsphere_reduced_motion", String(val));
    }
    if (getStoredToken()) {
      apiFetch("/auth/preferences", {
        method: "PUT",
        body: JSON.stringify({ reduced_motion: val }),
      }).catch(() => {});
    }
  }, []);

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
      apiFetch<{ theme: ThemeMode; default_agent_id?: string | null; reduced_motion?: boolean }>("/auth/preferences")
        .then((prefs) => {
          if (prefs?.theme) applyTheme(prefs.theme);
          if (typeof prefs?.reduced_motion === "boolean") {
            setReducedMotionState(prefs.reduced_motion);
            if (typeof document !== "undefined") {
              document.documentElement.dataset.reducedMotion = String(prefs.reduced_motion);
            }
          }
          if (prefs?.default_agent_id) {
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
  }, [applyTheme]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedTheme = (window.localStorage.getItem("agentsphere_theme") as ThemeMode) || "dark";
      applyTheme(savedTheme);
      const savedAccent = (window.localStorage.getItem("agentsphere_accent") as AccentMode) || "blue";
      setAccent(savedAccent);
      const savedDensity = (window.localStorage.getItem("agentsphere_density") as DensityMode) || "comfortable";
      setDensity(savedDensity);
      const savedMotion = window.localStorage.getItem("agentsphere_reduced_motion") === "true";
      setReducedMotionState(savedMotion);
      if (typeof document !== "undefined") {
        document.documentElement.dataset.reducedMotion = String(savedMotion);
      }
      const savedAgent = window.localStorage.getItem("agentsphere_active_agent");
      if (savedAgent) setActiveAgentIdState(savedAgent);
    }
    void refreshUser();
  }, [applyTheme, refreshUser, setAccent, setDensity]);

  const loginWithToken = useCallback(
    (token: string, profile: UserProfile) => {
      setStoredToken(token);
      setUser(profile);
      setLoading(false);
      queryClient.clear();
    },
    [queryClient]
  );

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

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider
        value={{
          theme: resolvedTheme,
          themePreference,
          setTheme,
          toggleTheme,
          accent,
          setAccent,
          density,
          setDensity,
          reducedMotion,
          setReducedMotion,
        }}
      >
        <AuthContext.Provider value={{ user, loading, loginWithToken, logout, refreshUser }}>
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
