"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient, isSupabaseRealtimeConfigured } from "@/lib/supabase";

export type ConnectivityState = "realtime" | "polling" | "offline";

export function useRealtimeSync(enabled: boolean): ConnectivityState {
  const queryClient = useQueryClient();
  const [connectivity, setConnectivity] = useState<ConnectivityState>(
    isSupabaseRealtimeConfigured() ? "realtime" : "polling"
  );

  useEffect(() => {
    if (!enabled) return;

    const handleOnline = () => {
      setConnectivity(isSupabaseRealtimeConfigured() ? "realtime" : "polling");
      queryClient.invalidateQueries();
    };
    const handleOffline = () => setConnectivity("offline");

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setConnectivity(navigator.onLine ? "polling" : "offline");
      const interval = window.setInterval(() => {
        if (navigator.onLine) {
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
          queryClient.invalidateQueries({ queryKey: ["posts"] });
          queryClient.invalidateQueries({ queryKey: ["timeline"] });
        }
      }, 15_000);
      return () => {
        window.clearInterval(interval);
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }

    const channel = supabase
      .channel("agentsphere-live-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["overview"] });
        queryClient.invalidateQueries({ queryKey: ["timeline"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, () => {
        queryClient.invalidateQueries({ queryKey: ["posts"] });
        queryClient.invalidateQueries({ queryKey: ["overview"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({ queryKey: ["overview"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "routing_decisions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["routing"] });
        queryClient.invalidateQueries({ queryKey: ["overview"] });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnectivity("realtime");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnectivity("polling");
        }
      });

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [enabled, queryClient]);

  return connectivity;
}
