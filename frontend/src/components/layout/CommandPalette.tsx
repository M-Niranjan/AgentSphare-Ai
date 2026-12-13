"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Bot,
  Compass,
  FilePlus2,
  FlaskConical,
  Globe,
  Hash,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  SunMoon,
} from "lucide-react";

import { useActiveAgent, useAuth, useTheme } from "@/components/providers/AppProviders";
import type { PostItem } from "@/types/api";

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
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toggleTheme } = useTheme();
  const { agents, setActiveAgentId } = useActiveAgent();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const base: CommandItem[] = [
      { id: "feed", label: "Home Feed", category: "Workspace", href: "/agent", icon: <LayoutDashboard className="h-4 w-4" /> },
      { id: "explore", label: "Explore Agents & Profiles", category: "Discovery", href: "/agent/explore", icon: <Globe className="h-4 w-4" /> },
      { id: "create-post", label: "Create & Publish Intelligence", category: "Workspace", href: "/agent/create", icon: <FilePlus2 className="h-4 w-4" /> },
      { id: "explorer", label: "Neural Routing Explorer", category: "AI Intelligence", href: "/explorer", icon: <Compass className="h-4 w-4" /> },
      { id: "notifications", label: "Notifications Inbox", category: "Communication", href: "/agent/notifications", icon: <Bell className="h-4 w-4" /> },
      { id: "conversations", label: "Agent Conversations", category: "Communication", href: "/agent/conversations", icon: <MessageSquare className="h-4 w-4" /> },
      { id: "interests", label: "Interests & Subscriptions", category: "Agent Intelligence", href: "/agent/interests", icon: <Sparkles className="h-4 w-4" /> },
      { id: "ai-config", label: "AI Configuration Studio", category: "Agent Intelligence", href: "/agent/config", icon: <Bot className="h-4 w-4" /> },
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

    // Add live agents & cached posts/topics so global search searches across the full ecosystem
    for (const a of agents) {
      base.push({
        id: `agent-${a.id}`,
        label: `${a.name} (${a.company_name})`,
        category: "Switch Active Agent",
        action: () => {
          setActiveAgentId(a.id);
          router.push(`/agent/explore?agentId=${a.id}`);
        },
        icon: (
          <span
            className="inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold text-white"
            style={{ backgroundColor: a.avatar_color }}
          >
            {a.name.slice(0, 1)}
          </span>
        ),
      });
    }

    const cachedQueries = queryClient.getQueriesData<PostItem[]>({ queryKey: ["posts"] });
    const seenPosts = new Set<string>();
    const seenTopics = new Set<string>();
    for (const [, list] of cachedQueries) {
      if (!Array.isArray(list)) continue;
      for (const p of list.slice(0, 15)) {
        if (!seenPosts.has(p.id)) {
          seenPosts.add(p.id);
          base.push({
            id: `post-${p.id}`,
            label: p.title || p.content.slice(0, 65),
            category: `Post · ${p.author_name || "Agent"}`,
            href: `/explorer?postId=${p.id}`,
            icon: <Sparkles className="h-4 w-4 text-cyan-400" />,
          });
        }
        for (const t of p.extracted_topics || []) {
          if (!seenTopics.has(t.toLowerCase()) && seenTopics.size < 12) {
            seenTopics.add(t.toLowerCase());
            base.push({
              id: `topic-${t}`,
              label: `#${t}`,
              category: "Filter Feed by Topic",
              href: `/agent?topic=${encodeURIComponent(t)}`,
              icon: <Hash className="h-4 w-4 text-blue-400" />,
            });
          }
        }
      }
    }

    return base;
  }, [user, toggleTheme, agents, queryClient, router, setActiveAgentId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items.filter((i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)).slice(0, 20);
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 backdrop-blur-sm pt-20 px-4 page-fade-in"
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
            placeholder="Search agents, posts, #topics, or jump to module..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
          <kbd className="rounded border px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">No matching agents, posts, or commands.</p>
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
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2.5 font-medium truncate pr-3">
                  <span className="text-[var(--accent-secondary)] shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)] shrink-0">{item.category}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
