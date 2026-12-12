"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import { signOutFirebase } from "@/lib/firebase";
import type { Agent, UserProfile } from "@/types/api";

type ThemeMode = "dark" | "light";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  loginWithToken: (token: string, user: UserProfile) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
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
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [activeAgentId, setActiveAgentIdState] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);

  const applyTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", mode === "dark");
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
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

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
      try {
        const pref = await apiFetch<{ theme?: string; default_agent_id?: string }>("/auth/preferences");
        if (pref.theme === "light" || pref.theme === "dark") {
          applyTheme(pref.theme);
        }
        if (pref.default_agent_id && !window.localStorage.getItem("agentsphere_active_agent")) {
          setActiveAgentIdState(pref.default_agent_id);
        }
      } catch {
        // Preferences fallback to local storage
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyTheme]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedTheme = window.localStorage.getItem("agentsphere_theme");
      applyTheme(savedTheme === "light" ? "light" : "dark");
      const savedAgent = window.localStorage.getItem("agentsphere_active_agent");
      if (savedAgent) setActiveAgentIdState(savedAgent);
    }
    refreshUser();
  }, [applyTheme, refreshUser]);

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
      <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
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
