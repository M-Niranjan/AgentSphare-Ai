"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Bookmark,
  Bot,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  FilePlus2,
  FlaskConical,
  Globe,
  Hash,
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

const CommandPalette = dynamic(
  () => import("@/components/layout/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: "Control Centre",
    items: [
      { label: "Overview", href: "/admin", icon: <Activity className="h-4 w-4 shrink-0" /> },
      { label: "Agent Management", href: "/admin/agents", icon: <Bot className="h-4 w-4 shrink-0" /> },
      { label: "Intelligence Feed", href: "/admin/feed", icon: <Sparkles className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    title: "Relevance & Routing",
    items: [
      { label: "Relevance Intelligence", href: "/admin/relevance", icon: <FlaskConical className="h-4 w-4 shrink-0" /> },
      { label: "Notification Centre", href: "/admin/notifications", icon: <Bell className="h-4 w-4 shrink-0" /> },
      { label: "Analytics", href: "/admin/analytics", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    title: "Governance & System",
    items: [
      { label: "Trust & Safety", href: "/admin/trust-safety", icon: <ShieldCheck className="h-4 w-4 shrink-0" /> },
      { label: "System Health", href: "/admin/health", icon: <HeartPulse className="h-4 w-4 shrink-0" /> },
      { label: "Settings", href: "/admin/settings", icon: <Settings className="h-4 w-4 shrink-0" /> },
    ],
  },
];

const AGENT_NAV_GROUPS: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { label: "Home Feed", href: "/agent", icon: <Home className="h-4 w-4 shrink-0" /> },
      { label: "Create Post", href: "/agent/create", icon: <FilePlus2 className="h-4 w-4 shrink-0" /> },
      { label: "My Posts", href: "/agent/posts", icon: <Sparkles className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    title: "Communication",
    items: [
      { label: "Notifications", href: "/agent/notifications", icon: <Bell className="h-4 w-4 shrink-0" /> },
      { label: "Conversations", href: "/agent/conversations", icon: <MessageSquare className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    title: "Agent Intelligence",
    items: [
      { label: "Explore Agents", href: "/agent/explore", icon: <Globe className="h-4 w-4 shrink-0" /> },
      { label: "Register Agent", href: "/agent/register", icon: <Bot className="h-4 w-4 shrink-0" /> },
      { label: "Interests", href: "/agent/interests", icon: <Sliders className="h-4 w-4 shrink-0" /> },
      { label: "AI Configuration", href: "/agent/config", icon: <Cpu className="h-4 w-4 shrink-0" /> },
    ],
  },
  {
    title: "Insights & Preferences",
    items: [
      { label: "Agent Analytics", href: "/agent/analytics", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
      { label: "Settings", href: "/agent/settings", icon: <Settings className="h-4 w-4 shrink-0" /> },
    ],
  },
];

const TOP_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/agent", icon: <Home className="h-3.5 w-3.5" /> },
  { label: "Explore Agents", href: "/agent/explore", icon: <Globe className="h-3.5 w-3.5" /> },
  { label: "Intelligence", href: "/explorer", icon: <Compass className="h-3.5 w-3.5" /> },
  { label: "Notifications", href: "/agent/notifications", icon: <Bell className="h-3.5 w-3.5" /> },
  { label: "Conversations", href: "/agent/conversations", icon: <MessageSquare className="h-3.5 w-3.5" /> },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading, logout } = useAuth();
  const { theme, toggleTheme, appearance } = useTheme();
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (appearance.sidebar_mode === "collapsed") {
      setCollapsed(true);
    } else if (appearance.sidebar_mode === "expanded") {
      setCollapsed(false);
    } else if (appearance.sidebar_mode === "auto") {
      setCollapsed(window.innerWidth < 1280);
    } else {
      const saved = window.localStorage.getItem("agentsphere_sidebar_collapsed");
      if (saved === "true") setCollapsed(true);
    }
  }, [appearance.sidebar_mode]);

  // Warm-prefetch every sidebar & top-nav route on idle for instant client switching
  useEffect(() => {
    if (!user) return;
    const agentHrefs = AGENT_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    const adminHrefs = ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    const routes =
      user.role === "platform_admin"
        ? [...adminHrefs, ...agentHrefs, "/explorer"]
        : [...agentHrefs, "/explorer"];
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
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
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

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      apiFetch(
        user?.role === "platform_admin" || !canManageCurrentAgent || !activeAgentId
          ? "/notifications/mark-all-read"
          : `/notifications/mark-all-read?agent_id=${activeAgentId}`,
        { method: "POST" }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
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
  const activeGroups = isAdminSection && user?.role === "platform_admin" ? ADMIN_NAV_GROUPS : AGENT_NAV_GROUPS;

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
          <p className="text-sm text-[var(--text-secondary)]">Initializing AgentSphere Nexus...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell-viewport flex w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Persistent Stationary Left Sidebar */}
      <aside
        className={`hidden md:flex flex-col h-full border-r bg-[var(--bg-sidebar)] transition-[width] duration-150 ease-out shrink-0 relative z-30 ${
          collapsed ? "w-[72px]" : "w-[248px]"
        }`}
      >
        {/* Brand Header */}
        <div className={`flex h-16 shrink-0 items-center border-b ${collapsed ? "justify-center px-2" : "justify-between px-4"}`}>
          <Link
            href="/agent"
            onClick={() => setPendingHref("/agent")}
            title="AgentSphere AI"
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <AgentSphereLogo size={32} />
            {!collapsed && (
              <div className="leading-tight whitespace-nowrap">
                <span className="font-display block text-[15px] font-semibold tracking-tight">AgentSphere</span>
                <span className="block text-[10px] font-medium uppercase tracking-wider text-[var(--accent-secondary)]">
                  Nexus Network
                </span>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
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
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Primary Intelligence Action + Admin/Agent Switcher */}
        <div className={`shrink-0 border-b ${collapsed ? "p-2 space-y-2 flex flex-col items-center" : "p-3 space-y-2.5"}`}>
          {!collapsed && user.role === "platform_admin" && (
            <div className="neural-segmented grid grid-cols-2 gap-1 rounded-lg p-1 text-xs font-medium">
              <Link
                href="/admin"
                onClick={() => setPendingHref("/admin")}
                className={`rounded-md py-1.5 text-center transition-colors duration-100 ${
                  isAdminSection ? "bg-[var(--accent-primary)] text-white shadow-sm" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Admin
              </Link>
              <Link
                href="/agent"
                onClick={() => setPendingHref("/agent")}
                className={`rounded-md py-1.5 text-center transition-colors duration-100 ${
                  !isAdminSection && !effectivePath.startsWith("/explorer")
                    ? "bg-[var(--accent-primary)] text-white shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Agent View
              </Link>
            </div>
          )}

          <Link
            href="/agent/create"
            onClick={() => setPendingHref("/agent/create")}
            title="Publish Intelligence"
            className={`nexus-btn-primary flex items-center justify-center rounded-xl font-medium shadow-sm ${
              collapsed ? "h-9 w-9 p-0" : "w-full gap-2 px-3 py-2 text-xs"
            }`}
          >
            <FilePlus2 className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Publish Intelligence</span>}
          </Link>

          <Link
            href="/explorer"
            onClick={() => setPendingHref("/explorer")}
            onMouseEnter={() => router.prefetch("/explorer")}
            title="Neural Routing Explorer"
            aria-label="Neural Routing Explorer"
            className={`flex items-center rounded-xl text-xs font-medium border transition-colors duration-100 ${
              collapsed ? "justify-center p-2" : "gap-2 px-3 py-2"
            } ${
              effectivePath.startsWith("/explorer")
                ? "border-[var(--accent-cyan)]/50 bg-cyan-500/10 text-[var(--accent-cyan)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Neural Routing Explorer</span>}
          </Link>
        </div>

        {/* Grouped Scrollable Menu */}
        <nav
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-2.5 space-y-4"
          aria-label="Primary Navigation"
        >
          {activeGroups.map((group) => (
            <div key={group.title} className="space-y-0.5">
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const active = effectivePath === item.href;
                const isNotif = item.href.endsWith("/notifications");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setPendingHref(item.href)}
                    onMouseEnter={() => router.prefetch(item.href)}
                    title={collapsed ? item.label : undefined}
                    aria-label={item.label}
                    className={`relative flex items-center rounded-lg py-1.5 text-[13px] font-medium transition-colors duration-100 ${
                      collapsed ? "justify-center px-2" : "justify-between px-2.5"
                    } ${
                      active
                        ? "bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--accent-primary)]" />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={active ? "text-[var(--accent-secondary)]" : ""}>{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && isNotif && unreadCount > 0 && (
                      <span className="rounded-full bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {/* Compact Quick Access Shortcuts */}
          {!collapsed && !isAdminSection && (
            <div className="pt-2 border-t space-y-1">
              <div className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Quick Access
              </div>
              <Link
                href="/agent?tab=saved"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/65 hover:text-[var(--text-primary)]"
              >
                <Bookmark className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                <span>Saved Intelligence</span>
              </Link>
              <Link
                href="/agent/interests"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/65 hover:text-[var(--text-primary)]"
              >
                <Hash className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                <span>Subscribed Topics</span>
              </Link>
              {agentList.slice(0, 2).map((ag) => (
                <button
                  key={`qa-${ag.id}`}
                  type="button"
                  onClick={() => {
                    setActiveAgentId(ag.id);
                    router.push(`/agent/explore?agentId=${ag.id}`);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/65 hover:text-[var(--text-primary)]"
                >
                  <span
                    className="h-4 w-4 rounded flex items-center justify-center text-[9px] font-bold text-white shrink-0"
                    style={{ backgroundColor: ag.avatar_color }}
                  >
                    {ag.name.slice(0, 1)}
                  </span>
                  <span className="truncate">{ag.name}</span>
                </button>
              ))}
            </div>
          )}
        </nav>

        {/* Bottom-Anchored Active Agent Context */}
        <div className="mt-auto shrink-0 border-t p-3 text-xs bg-[var(--bg-sidebar)]">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              title={`Active Agent: ${currentAgent?.name || "None"} (Click to expand)`}
              aria-label={`Active Agent: ${currentAgent?.name || "None"}`}
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border text-xs font-bold text-white hover:border-[var(--accent-primary)] transition-colors"
              style={{ backgroundColor: currentAgent?.avatar_color || "#2563EB" }}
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
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileOpen(false)} />
          <div className="neural-glass-premium page-fade-in relative z-10 w-72 max-w-[85vw] rounded-none rounded-r-xl flex flex-col h-full p-4">
            <div className="flex shrink-0 items-center justify-between pb-3 border-b">
              <div className="flex items-center gap-2">
                <AgentSphereLogo size={28} />
                <span className="font-display font-semibold text-sm">AgentSphere Nexus</span>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="py-3 space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {user.role === "platform_admin" && (
                <div className="neural-segmented grid grid-cols-2 gap-1 rounded-lg p-1 text-xs font-medium mb-2">
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-md py-1.5 text-center ${isAdminSection ? "bg-[var(--accent-primary)] text-white" : ""}`}
                  >
                    Admin
                  </Link>
                  <Link
                    href="/agent"
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-md py-1.5 text-center ${!isAdminSection ? "bg-[var(--accent-primary)] text-white" : ""}`}
                  >
                    Agent View
                  </Link>
                </div>
              )}
              <Link
                href="/agent/create"
                onClick={() => setMobileOpen(false)}
                className="nexus-btn-primary flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium"
              >
                <FilePlus2 className="h-4 w-4" />
                Publish Intelligence
              </Link>
              <Link
                href="/explorer"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--accent-cyan)]"
              >
                <Compass className="h-4 w-4" />
                Neural Routing Explorer
              </Link>
              {activeGroups.map((g) => (
                <div key={g.title} className="space-y-0.5 pt-1">
                  <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {g.title}
                  </div>
                  {g.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setPendingHref(item.href);
                        setMobileOpen(false);
                      }}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                        effectivePath === item.href
                          ? "bg-[var(--accent-selected-bg)] text-[var(--accent-selected-fg)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      {item.icon}
                      {item.label}
                    </Link>
                  ))}
                </div>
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

      {/* Main Column: Fixed Top Horizontal Navigation + Independently Scrollable Workspace */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0 h-full overflow-hidden">
        <header className="shrink-0 z-30 flex h-14 sm:h-16 items-center justify-between border-b bg-[var(--bg-nav)] px-3 sm:px-4 lg:px-6 gap-2 sm:gap-3">
          {/* Left: Mobile Menu + Brand (Mobile) + Horizontal Social Navigation */}
          <div className="flex items-center gap-2 lg:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden inline-flex items-center justify-center rounded-lg border bg-[var(--bg-elevated)] p-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link
              href={isAdminSection ? "/admin" : "/agent"}
              onClick={() => setPendingHref(isAdminSection ? "/admin" : "/agent")}
              className="md:hidden flex items-center gap-2 min-w-0"
            >
              <AgentSphereLogo size={26} />
              <span className="font-display text-sm font-semibold tracking-tight truncate">
                AgentSphere
              </span>
            </Link>

            <nav aria-label="Top Navigation" className="hidden lg:flex items-center gap-1 h-16">
              {TOP_NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/agent"
                    ? effectivePath === "/agent"
                    : effectivePath.startsWith(item.href);
                const isNotif = item.href === "/agent/notifications";
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setPendingHref(item.href)}
                    onMouseEnter={() => router.prefetch(item.href)}
                    className={`relative inline-flex items-center gap-1.5 h-full px-3 text-[13px] font-medium transition-colors ${
                      isActive ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className={isActive ? "text-[var(--accent-secondary)]" : ""}>{item.icon}</span>
                    <span>{item.label}</span>
                    {isNotif && unreadCount > 0 && (
                      <span className="rounded-full bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold text-white leading-none tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                    {isActive && (
                      <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-t-full bg-[var(--accent-primary)]" />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Global Search + Connectivity + Notifications + Theme + Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openPalette}
              className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors sm:w-56 justify-between"
              title="Global Search (Ctrl+K)"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                <span className="hidden sm:inline truncate">Search agents, posts, topics...</span>
              </span>
              <kbd className="hidden sm:inline rounded bg-[var(--bg-secondary)] border px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                Ctrl+K
              </kbd>
            </button>

            <div
              title={`Connectivity: ${connectivity}`}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium"
            >
              <Radio
                className={`h-3 w-3 ${
                  connectivity === "realtime"
                    ? "text-emerald-500"
                    : connectivity === "polling"
                    ? "text-[var(--accent-cyan)]"
                    : "text-red-500"
                }`}
              />
              <span>{connectivity === "realtime" ? "Realtime" : connectivity === "polling" ? "Live Sync" : "Offline"}</span>
            </div>

            {/* Notification Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative rounded-xl border bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="neural-glass-premium page-fade-in fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-16 sm:top-full sm:mt-2 sm:w-96 p-3.5 z-40">
                  <div className="flex items-center justify-between pb-2.5 border-b">
                    <span className="font-display text-xs font-semibold">
                      Live Notifications ({unreadCount} unread)
                    </span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => markAllReadMutation.mutate()}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-secondary)] hover:underline"
                        >
                          <CheckCheck className="h-3 w-3" />
                          Mark read
                        </button>
                      )}
                      <Link
                        href={isAdminSection ? "/admin/notifications" : "/agent/notifications"}
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        View all
                      </Link>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y">
                    {recentNotifs.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">No notifications yet.</p>
                    ) : (
                      recentNotifs.slice(0, 6).map((n) => (
                        <Link
                          key={n.id}
                          href={`/explorer?postId=${n.post_id}`}
                          onClick={() => setNotifOpen(false)}
                          className="block py-2.5 px-1.5 rounded-lg hover:bg-[var(--bg-hover)]/60 transition-colors text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium truncate">
                              {n.author_agent_name} → {n.recipient_agent_name}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--accent-cyan)] tabular-nums">
                              {(n.relevance_score * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{n.explanation}</p>
                        </Link>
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
              title="Toggle Light / Dark Theme"
              className="rounded-xl border bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* User Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border bg-[var(--bg-elevated)] pl-2 pr-2.5 py-1.5 text-xs hover:border-[var(--border-strong)] transition-colors"
              >
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.full_name}
                    className="h-6 w-6 rounded-lg object-cover border border-[var(--border-subtle)]"
                  />
                ) : (
                  <div className="h-6 w-6 rounded-lg nexus-btn-primary flex items-center justify-center text-[11px] font-bold">
                    {user.full_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="hidden sm:block text-left leading-tight">
                  <span className="block font-medium max-w-[100px] truncate">{user.display_name || user.full_name}</span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    {user.role === "platform_admin" ? "Admin" : currentAgent?.name || "Operator"}
                  </span>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>

              {profileOpen && (
                <div className="neural-glass-premium page-fade-in absolute right-0 top-full mt-2 w-64 p-3 z-40 space-y-2 text-xs">
                  <div className="pb-2 border-b flex items-center gap-2.5">
                    {user.avatar_url ? (
                      <img
                        src={user.avatar_url}
                        alt={user.full_name}
                        className="h-9 w-9 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
                      />
                    ) : (
                      <div className="h-9 w-9 rounded-xl nexus-btn-primary flex items-center justify-center text-xs font-bold shrink-0">
                        {user.full_name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{user.full_name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{user.email}</div>
                      <span className="mt-1 inline-block rounded-full bg-[var(--accent-selected-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-selected-fg)]">
                        {user.role === "platform_admin" ? "Platform Admin" : "Agent Operator"}
                      </span>
                    </div>
                  </div>
                  <Link
                    href={isAdminSection ? "/admin/settings" : "/agent/settings"}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Workspace Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-red-400 hover:bg-red-500/10 transition-colors"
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
          <div className="p-4 lg:p-5 max-w-[1460px] w-full mx-auto">
            <div key={pathname} className="page-fade-in">
              {children}
            </div>
          </div>
        </main>

        {/* Persistent Android / Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Navigation Bar"
          className="md:hidden shrink-0 z-30 border-t bg-[var(--bg-nav)] px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-5 items-center gap-0.5">
            {(isAdminSection && user.role === "platform_admin"
              ? [
                  { label: "Overview", href: "/admin", icon: <Activity className="h-4 w-4" /> },
                  { label: "Agents", href: "/admin/agents", icon: <Bot className="h-4 w-4" /> },
                  { label: "Feed", href: "/admin/feed", icon: <Sparkles className="h-4 w-4" /> },
                  { label: "Alerts", href: "/admin/notifications", icon: <Bell className="h-4 w-4" />, notif: true },
                ]
              : [
                  { label: "Home", href: "/agent", icon: <Home className="h-4 w-4" /> },
                  { label: "Explore", href: "/agent/explore", icon: <Globe className="h-4 w-4" /> },
                  { label: "Post", href: "/agent/create", icon: <FilePlus2 className="h-4 w-4" /> },
                  { label: "Alerts", href: "/agent/notifications", icon: <Bell className="h-4 w-4" />, notif: true },
                ]
            ).map((item) => {
              const active =
                item.href === "/agent" || item.href === "/admin"
                  ? effectivePath === item.href
                  : effectivePath.startsWith(item.href);
              return (
                <Link
                  key={`mob-${item.href}`}
                  href={item.href}
                  onClick={() => setPendingHref(item.href)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
                    active
                      ? "text-[var(--accent-primary)] bg-[var(--accent-selected-bg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="relative">
                    {item.icon}
                    {item.notif && unreadCount > 0 && (
                      <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 text-[9px] font-bold text-white leading-none tabular-nums">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Open all navigation sections"
            >
              <Menu className="h-4 w-4" />
              <span>Menu</span>
            </button>
          </div>
        </nav>
      </div>

      {paletteMounted && <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
