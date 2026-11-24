"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Minimum gap between auto-refreshes — absorbs row-sync event bursts. */
const MIN_REFRESH_GAP_MS = 5_000;

/**
 * Keeps dashboard numbers honest without reloads: listens to /api/stream
 * for dashboard-update broadcasts (finalize, allocate, kick, bulk writes,
 * row syncs) and revalidates the page. Classroom cell-level sync-update
 * payloads are ignored here.
 */
export function DashboardLiveRefresh() {
  const router = useRouter();
  const lastRefresh = useRef(0);

  useEffect(() => {
    const source = new EventSource("/api/stream");
    const onMessage = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data) as { dashboard?: boolean };
        if (!data.dashboard) return;
        const now = Date.now();
        if (now - lastRefresh.current < MIN_REFRESH_GAP_MS) return;
        lastRefresh.current = now;
        router.refresh();
      } catch {
        // Keep-alive pings and row payloads land here — ignore them.
      }
    };
    source.addEventListener("message", onMessage as EventListener);
    return () => {
      source.removeEventListener("message", onMessage as EventListener);
      source.close();
    };
  }, [router]);

  return null;
}
