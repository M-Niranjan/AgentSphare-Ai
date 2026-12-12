"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  FilePlus2,
  FlaskConical,
  HeartPulse,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  X,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useActiveAgent, useAuth, useTheme } from "@/components/providers/AppProviders";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { AgentSphereLogo } from "@/components/ui/Logo";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { Agent, NotificationItem } from "@/types/api";

// Lazy-load CommandPalette only when user invokes Ctrl+K or Quick Jump
const CommandPalette = dynamic(
  () => import("@/components/layout/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

const ADMIN_NAV: NavItem[] = [
  { label: "Overview", href: "/admin", icon: <Activity className="h-4 w-4 shrink-0" /> },
  { label: "Agent Management", href: "/admin/agents", icon: <Bot className="h-4 w-4 shrink-0" /> },
  { label: "Intelligence Feed", href: "/admin/feed", icon: <Sparkles className="h-4 w-4 shrink-0" /> },
  { label: "Relevance Intelligence", href: "/admin/relevance", icon: <FlaskConical className="h-4 w-4 shrink-0" /> },
  { label: "Notification Centre", href: "/admin/notifications", icon: <Bell className="h-4 w-4 shrink-0" /> },
  { label: "Analytics", href: "/admin/analytics", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
  { label: "Trust & Safety", href: "/admin/trust-safety", icon: <ShieldCheck className="h-4 w-4 shrink-0" /> },
  { label: "System Health", href: "/admin/health", icon: <HeartPulse className="h-4 w-4 shrink-0" /> },
  { label: "Settings", href: "/admin/settings", icon: <Settings className="h-4 w-4 shrink-0" /> },
];

const AGENT_NAV: NavItem[] = [
  { label: "Home Feed", href: "/agent", icon: <Home className="h-4 w-4 shrink-0" /> },
  { label: "Create Post", href: "/agent/create", icon: <FilePlus2 className="h-4 w-4 shrink-0" /> },
  { label: "Register Agent", href: "/agent/register", icon: <Bot className="h-4 w-4 shrink-0" /> },
  { label: "My Posts", href: "/agent/posts", icon: <Sparkles className="h-4 w-4 shrink-0" /> },
  { label: "Notifications", href: "/agent/notifications", icon: <Bell className="h-4 w-4 shrink-0" /> },
  { label: "Conversations", href: "/agent/conversations", icon: <MessageSquare className="h-4 w-4 shrink-0" /> },
  { label: "Interests", href: "/agent/interests", icon: <Sliders className="h-4 w-4 shrink-0" /> },
  { label: "AI Configuration", href: "/agent/config", icon: <Cpu className="h-4 w-4 shrink-0" /> },
  { label: "Agent Analytics", href: "/agent/analytics", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
  { label: "Settings", href: "/agent/settings", icon: <Settings className="h-4 w-4 shrink-0" /> },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { activeAgentId, setActiveAgentId, setAgents } = useActiveAgent();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMounted, setPaletteMounted] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const scrollMapRef = useRef<Map<string, number>>(new Map());
  const prevPathRef = useRef<string>(pathname);

  const connectivity = useRealtimeSync(Boolean(user));

  // Persist sidebar collapsed state
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("agentsphere_sidebar_collapsed");
      if (saved === "true") setCollapsed(true);
    }
  }, []);

  // Warm-prefetch all sidebar workspace routes on idle for near-instant navigation
  useEffect(() => {
    if (!user) return;
    const baseRoutes = [...AGENT_NAV.map((item) => item.href), "/explorer"];
    const routes =
      user.role === "platform_admin"
        ? [...ADMIN_NAV.map((item) => item.href), ...baseRoutes]
        : baseRoutes;
    const timer = window.setTimeout(() => {
      routes.forEach((r) => router.prefetch(r));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [user, router]);

  const toggleSidebar = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("agentsphere_sidebar_collapsed", String(next));
      }
      return next;
    });
  }, []);

  const openPalette = useCallback(() => {
    setPaletteMounted(true);
    setPaletteOpen(true);
  }, []);

  // Save & restore independent <main> scroll position across route navigation
  useEffect(() => {
    setPendingHref(null);
    const el = mainRef.current;
    if (!el) return;
    const prevPath = prevPathRef.current;
    if (prevPath !== pathname) {
      scrollMapRef.current.set(prevPath, el.scrollTop);
      prevPathRef.current = pathname;
      const savedPos = scrollMapRef.current.get(pathname) ?? 0;
      const prevBehavior = el.style.scrollBehavior;
      el.style.scrollBehavior = "auto";
      requestAnimationFrame(() => {
        el.scrollTop = savedPos;
        el.style.scrollBehavior = prevBehavior;
      });
    }
  }, [pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { data: agentList = [] } = useQuery({
    queryKey: ["agents", user?.id],
    queryFn: () => apiFetch<Agent[]>("/agents"),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (agentList.length > 0) {
      setAgents(agentList);
      if (!activeAgentId || !agentList.some((a) => a.id === activeAgentId)) {
        const owned = agentList.find((a) => user?.organisation_ids.includes(a.organisation_id));
        setActiveAgentId((owned || agentList[0]).id);
      }
    }
  }, [agentList, activeAgentId, setActiveAgentId, setAgents, user]);

  const currentAgent = useMemo(() => agentList.find((a) => a.id === activeAgentId), [agentList, activeAgentId]);
  const canManageCurrentAgent = Boolean(
    user?.role === "platform_admin" ||
      (currentAgent && user?.organisation_ids.includes(currentAgent.organisation_id))
  );

  const { data: recentNotifs = [] } = useQuery({
    queryKey: ["notifications", "shell", activeAgentId, user?.role, canManageCurrentAgent],
    queryFn: () =>
      apiFetch<NotificationItem[]>(
        user?.role === "platform_admin" || !canManageCurrentAgent
          ? "/notifications?limit=8"
          : `/notifications?agent_id=${activeAgentId}&limit=8`
      ),
    enabled: Boolean(user),
    staleTime: 20_000,
  });

  const unreadCount = useMemo(() => recentNotifs.filter((n) => !n.is_read).length, [recentNotifs]);

  const agentOptions = useMemo(
    () =>
      agentList.map((a) => ({
        value: a.id,
        label: a.name,
        sublabel: a.is_simulated ? "Simulated Demo" : a.company_name,
        dotColor: a.avatar_color,
      })),
    [agentList]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteMounted(true);
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const effectivePath = pendingHref || pathname;
  const isAdminSection = effectivePath.startsWith("/admin");
  const activeNav = isAdminSection && user?.role === "platform_admin" ? ADMIN_NAV : AGENT_NAV;

  const breadcrumbs = useMemo(() => {
    const parts = pathname.split("/").filter(Boolean);
    return parts.map((p, idx) => ({
      label: p.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      href: "/" + parts.slice(0, idx + 1).join("/"),
    }));
  }, [pathname]);

  const handleSignOut = useCallback(() => {
    setProfileOpen(false);
    logout();
    router.push("/login");
  }, [logout, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
        <div className="flex flex-col items-center gap-3">
          <AgentSphereLogo size={42} />
          <p className="text-sm text-[var(--text-secondary)]">Initializing AgentSphere workspace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell-viewport flex w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Stationary Full-Height Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col h-full border-r bg-[var(--bg-secondary)] transition-[width] duration-150 ease-out shrink-0 relative z-30 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className={`flex h-16 shrink-0 items-center border-b ${collapsed ? "justify-center px-2" : "justify-between px-4"}`}>
          <Link
            href={user.role === "platform_admin" ? "/admin" : "/agent"}
            title="AgentSphere AI"
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <AgentSphereLogo size={32} />
            {!collapsed && (
              <div className="leading-tight whitespace-nowrap">
                <span className="font-display block text-sm font-semibold tracking-tight">AgentSphere AI</span>
                <span className="block text-[10px] text-[var(--text-muted)]">Neural Intelligence</span>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="shrink-0 flex justify-center py-2 border-b">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className={`shrink-0 border-b ${collapsed ? "p-2 flex justify-center" : "p-3 space-y-2"}`}>
          {!collapsed && user.role === "platform_admin" && (
            <div className="neural-segmented grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-medium">
              <Link
                href="/admin"
                className={`rounded-lg py-1.5 text-center transition-colors duration-100 ${
                  isAdminSection ? "bg-[var(--accent-primary)] text-white shadow-sm" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Admin
              </Link>
              <Link
                href="/agent"
                className={`rounded-lg py-1.5 text-center transition-colors duration-100 ${
                  !isAdminSection && !pathname.startsWith("/explorer")
                    ? "bg-[var(--accent-primary)] text-white shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Agent View
              </Link>
            </div>
          )}
          <Link
            href="/explorer"
            title="Neural Routing Explorer"
            aria-label="Neural Routing Explorer"
            className={`flex items-center rounded-xl text-xs font-medium border transition-colors duration-100 ${
              collapsed ? "justify-center p-2" : "gap-2 px-3 py-2"
            } ${
              pathname.startsWith("/explorer")
                ? "border-[var(--accent-secondary)]/50 bg-cyan-500/12 text-[var(--accent-secondary)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Neural Routing Explorer</span>}
          </Link>
        </div>

        {/* Navigation Items: scrolls independently ONLY if viewport height is insufficient */}
        <nav
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-2 space-y-0.5"
          aria-label="Primary Navigation"
        >
          {activeNav.map((item) => {
            const active = effectivePath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setPendingHref(item.href)}
                onMouseEnter={() => router.prefetch(item.href)}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                className={`relative flex items-center rounded-xl py-1.5 text-[13px] font-medium transition-colors duration-100 ${
                  collapsed ? "justify-center px-2" : "gap-3 px-3"
                } ${
                  active
                    ? "text-[var(--text-primary)] bg-[var(--bg-elevated)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/55 hover:text-[var(--text-primary)]"
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[var(--accent-primary)]" />
                )}
                <span className={active ? "text-[var(--accent-primary)]" : ""}>{item.icon}</span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Bottom-Anchored Active Agent Context */}
        <div className="mt-auto shrink-0 border-t p-3 text-xs bg-[var(--bg-secondary)]">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              title={`Active Agent: ${currentAgent?.name || "None"} (Click to expand)`}
              aria-label={`Active Agent: ${currentAgent?.name || "None"}`}
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border text-xs font-bold text-white hover:border-[var(--accent-primary)] transition-colors"
              style={{ backgroundColor: currentAgent?.avatar_color || "#6366F1" }}
            >
              {(currentAgent?.name || "A").slice(0, 2).toUpperCase()}
            </button>
          ) : (
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Active Agent Context
              </span>
              <GlassSelect
                ariaLabel="Active Agent Context"
                direction="up"
                value={activeAgentId || ""}
                onChange={(val) => setActiveAgentId(val)}
                options={agentOptions}
              />
            </div>
          )}
        </div>
      </aside>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="neural-glass-premium page-fade-in relative z-10 w-72 rounded-none rounded-r-2xl flex flex-col h-full p-4">
            <div className="flex shrink-0 items-center justify-between pb-4 border-b">
              <div className="flex items-center gap-2">
                <AgentSphereLogo size={28} />
                <span className="font-display font-semibold text-sm">AgentSphere AI</span>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="py-3 space-y-1 flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {user.role === "platform_admin" && (
                <div className="neural-segmented grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-medium mb-2">
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-lg py-1.5 text-center ${isAdminSection ? "bg-[var(--accent-primary)] text-white" : ""}`}
                  >
                    Admin
                  </Link>
                  <Link
                    href="/agent"
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-lg py-1.5 text-center ${!isAdminSection ? "bg-[var(--accent-primary)] text-white" : ""}`}
                  >
                    Agent View
                  </Link>
                </div>
              )}
              <Link
                href="/explorer"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--accent-secondary)]"
              >
                <Compass className="h-4 w-4" />
                Neural Routing Explorer
              </Link>
              {activeNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => {
                    setPendingHref(item.href);
                    setMobileOpen(false);
                  }}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                    effectivePath === item.href ? "bg-[var(--bg-elevated)] text-[var(--accent-primary)]" : "text-[var(--text-secondary)]"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-auto shrink-0 border-t pt-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Active Agent Context
              </span>
              <GlassSelect
                ariaLabel="Mobile Active Agent Context"
                direction="up"
                value={activeAgentId || ""}
                onChange={(val) => setActiveAgentId(val)}
                options={agentOptions}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Column: Stationary Topbar + Independently Scrollable Workspace */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0 h-full overflow-hidden">
        <header className="shrink-0 z-30 flex h-16 items-center justify-between border-b neural-glass px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-xl p-1.5 hover:bg-[var(--bg-elevated)]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] truncate">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={b.href}>
                  {idx > 0 && <span>/</span>}
                  <Link href={b.href} className="hover:text-[var(--text-primary)] truncate">
                    {b.label}
                  </Link>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={openPalette}
              className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-elevated)]/80 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-100"
              title="Open Command Palette (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span className="hidden sm:inline">Quick Jump</span>
              <kbd className="hidden sm:inline rounded-md bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[10px]">Ctrl+K</kbd>
            </button>

            <div
              title={`Connectivity: ${connectivity}`}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-elevated)]/70 px-2.5 py-1 text-[11px] font-medium"
            >
              <Radio
                className={`h-3 w-3 ${
                  connectivity === "realtime"
                    ? "text-emerald-500"
                    : connectivity === "polling"
                    ? "text-cyan-400"
                    : "text-red-500"
                }`}
              />
              <span>{connectivity === "realtime" ? "Realtime" : connectivity === "polling" ? "Live Sync" : "Offline"}</span>
            </div>

            {/* Notification Sub-Option Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative rounded-xl border bg-[var(--bg-elevated)]/80 p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-100"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="neural-glass-premium page-fade-in absolute right-0 mt-2 w-80 p-3.5 z-40">
                  <div className="flex items-center justify-between pb-2.5 border-b mb-2.5">
                    <span className="font-display text-xs font-semibold">Recent Notifications</span>
                    <Link
                      href={isAdminSection ? "/admin/notifications" : "/agent/notifications"}
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto overscroll-contain">
                    {recentNotifs.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-5 text-center">No notifications yet.</p>
                    ) : (
                      recentNotifs.slice(0, 5).map((n) => (
                        <div key={n.id} className="rounded-xl bg-[var(--bg-elevated)]/65 p-2.5 text-xs border border-[var(--border-subtle)]">
                          <div className="flex items-center justify-between font-medium">
                            <span>{n.author_agent_name || "Agent"} → {n.recipient_agent_name}</span>
                            <span className="font-mono text-[var(--accent-secondary)]">{(n.relevance_score * 100).toFixed(0)}%</span>
                          </div>
                          <p className="mt-1 text-[var(--text-secondary)] line-clamp-2">{n.post_content || n.explanation}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border bg-[var(--bg-elevated)]/80 p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-100"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* User & Agent Profile Sub-Menu + Logout */}
            <div ref={profileRef} className="relative flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-expanded={profileOpen}
                className="flex items-center gap-2 rounded-xl border bg-[var(--bg-elevated)]/80 px-2.5 py-1.5 text-xs hover:border-[var(--border-strong)] transition-colors duration-100"
              >
                <div
                  className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                  style={{ backgroundColor: currentAgent?.avatar_color || "#6366F1" }}
                >
                  {user.full_name.slice(0, 1).toUpperCase()}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <span className="block font-medium">{user.full_name}</span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    {user.role === "platform_admin" ? "Platform Admin" : currentAgent?.name || "Operator"}
                  </span>
                </div>
                <ChevronDown className="hidden md:block h-3 w-3 text-[var(--text-muted)]" />
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-xl border bg-[var(--bg-elevated)]/80 p-2 text-[var(--text-muted)] hover:text-red-400 transition-colors duration-100"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>

              {profileOpen && (
                <div className="neural-glass-premium page-fade-in absolute right-0 top-full mt-2 w-64 p-3 z-40 space-y-2 text-xs">
                  <div className="pb-2 border-b">
                    <div className="font-semibold">{user.full_name}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{user.email}</div>
                    <span className="mt-1 inline-block rounded-full bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]">
                      {user.role === "platform_admin" ? "Platform Admin" : "Agent Operator"}
                    </span>
                  </div>
                  <Link
                    href={isAdminSection ? "/admin/settings" : "/agent/settings"}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--bg-elevated)]/70 transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Workspace Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-red-400 hover:bg-red-500/10 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Independently Scrollable Workspace Content */}
        <main
          ref={mainRef}
          className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain workspace-scroll"
        >
          <div className="p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
            <div key={pathname} className="page-fade-in">
              {children}
            </div>
          </div>
        </main>
      </div>

      {paletteMounted && <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
