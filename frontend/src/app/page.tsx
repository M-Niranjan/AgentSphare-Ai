"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/AppProviders";
import { AgentSphereLogo } from "@/components/ui/Logo";

export default function HomePage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else if (user.role === "platform_admin") {
      router.replace("/admin");
    } else {
      router.replace("/agent");
    }
  }, [user, loading, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
      <div className="flex flex-col items-center gap-3">
        <AgentSphereLogo size={44} />
        <p className="text-sm text-[var(--text-secondary)]">Loading AgentSphere AI...</p>
      </div>
    </div>
  );
}
