"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, OctagonX } from "lucide-react";
import type { QueueSummary } from "@/lib/sheetsWriteQueue";

const POLL_MS = 30_000;

type State = "loading" | "idle" | "working" | "failed";

/**
 * Sheets sync indicator: polls the aggregate queue summary (counts only —
 * no job details cross the boundary) and reflects write health.
 */
export function SyncHealthChip() {
  const [state, setState] = useState<State>("loading");
  const [detail, setDetail] = useState("");

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/queue-summary", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as {
          summary?: QueueSummary;
        };
        const s = body.summary;
        if (!s || cancelled) return;
        const active = s.queued + s.running;
        if (s.failed > 0) {
          setState("failed");
          setDetail(`${s.failed} write${s.failed === 1 ? "" : "s"} failed`);
        } else if (active > 0) {
          setState("working");
          setDetail(`${active} write${active === 1 ? "" : "s"} in flight`);
        } else {
          setState("idle");
          setDetail(s.total > 0 ? `${s.total} recent writes synced` : "Sheets in sync");
        }
      } catch {
        // Offline or tunnel hiccup — stay on the last known state.
      }
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (state === "loading") return null;

  const styles =
    state === "failed"
      ? "border-rose-500/25 bg-rose-500/10 text-rose-300"
      : state === "working"
        ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
        : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300";

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${styles}`}
      title="Google Sheets write queue"
    >
      {state === "failed" ? (
        <OctagonX className="h-3.5 w-3.5" />
      ) : state === "working" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5" />
      )}
      {detail}
    </span>
  );
}
