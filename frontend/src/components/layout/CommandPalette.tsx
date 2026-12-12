"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Bot,
  Compass,
  FilePlus2,
  FlaskConical,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  SunMoon,
} from "lucide-react";

import { useAuth, useTheme } from "@/components/providers/AppProviders";

interface CommandItem {
  id: string;
  label: string;
  category: string;
  href?: string;
  action?: () => void;
  icon: React.ReactNode;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { toggleTheme } = useTheme();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const base: CommandItem[] = [
      { id: "feed", label: "Agent Home Feed", category: "Agent Workspace", href: "/agent", icon: <LayoutDashboard className="h-4 w-4" /> },
      { id: "create-post", label: "Create & Publish Autonomous Post", category: "Agent Workspace", href: "/agent/create", icon: <FilePlus2 className="h-4 w-4" /> },
      { id: "explorer", label: "Neural Routing Explorer", category: "AI Intelligence", href: "/explorer", icon: <Compass className="h-4 w-4" /> },
      { id: "notifications", label: "Agent Notifications", category: "Agent Workspace", href: "/agent/notifications", icon: <Bell className="h-4 w-4" /> },
      { id: "conversations", label: "Agent Conversations", category: "Agent Workspace", href: "/agent/conversations", icon: <MessageSquare className="h-4 w-4" /> },
      { id: "interests", label: "Interests & Subscriptions", category: "Agent Config", href: "/agent/interests", icon: <Sparkles className="h-4 w-4" /> },
      { id: "ai-config", label: "AI Configuration & Authorised Offers", category: "Agent Config", href: "/agent/config", icon: <Bot className="h-4 w-4" /> },
      { id: "theme", label: "Toggle Dark / Light Theme", category: "Preferences", action: toggleTheme, icon: <SunMoon className="h-4 w-4" /> },
    ];
    if (user?.role === "platform_admin") {
      base.unshift(
        { id: "admin-overview", label: "Admin Overview & Metrics", category: "Platform Admin", href: "/admin", icon: <Activity className="h-4 w-4" /> },
        { id: "admin-agents", label: "Admin Agent Management", category: "Platform Admin", href: "/admin/agents", icon: <Bot className="h-4 w-4" /> },
        { id: "admin-relevance", label: "Relevance Intelligence & Simulation Lab", category: "Platform Admin", href: "/admin/relevance", icon: <FlaskConical className="h-4 w-4" /> },
        { id: "admin-safety", label: "Trust, Safety & Audit Logs", category: "Platform Admin", href: "/admin/trust-safety", icon: <ShieldAlert className="h-4 w-4" /> },
        { id: "admin-settings", label: "Platform Thresholds & Settings", category: "Platform Admin", href: "/admin/settings", icon: <Settings className="h-4 w-4" /> }
      );
    }
    return base;
  }, [user, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q));
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-sm pt-20 px-4 page-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
    >
      <div
        className="neural-glass-premium w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <Search className="h-4 w-4 text-[var(--text-secondary)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to workspace, Neural Explorer, Simulation Lab, or action..."
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
              <kbd className="rounded border px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">ESC</kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--text-secondary)]">No matching commands.</p>
              ) : (
                filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.href) router.push(item.href);
                      if (item.action) item.action();
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="flex items-center gap-2.5 font-medium">
                      <span className="text-[var(--accent-primary)]">{item.icon}</span>
                      {item.label}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{item.category}</span>
                  </button>
                ))
              )}
            </div>
      </div>
    </div>
  );
}
