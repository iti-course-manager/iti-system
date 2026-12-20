"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { pullFromSheetsAction } from "./actions";

type SyncStatus = {
  ok: boolean;
  message: string;
};

export function DbSyncPanel({ dbPath = "./data/iti.db.json" }: { dbPath?: string }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const handlePullFromSheets = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setStatus(null);
    try {
      const result = await pullFromSheetsAction();
      if (result.success) {
        setStatus({
          ok: true,
          message: result.summary
            ? `Refreshed local mirror (${result.summary}).`
            : "Local mirror refreshed from Google Sheets.",
        });
      } else {
        setStatus({ ok: false, message: result.error || "Mirror refresh failed." });
      }
    } catch (error: unknown) {
      setStatus({
        ok: false,
        message: error instanceof Error ? error.message : "Mirror refresh failed unexpectedly.",
      });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-4 p-4 sm:p-6 max-w-3xl mx-auto">
      <div className="glass-panel hud-ring noise-overlay animate-rise p-5">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl border border-itiAccent/30 bg-itiAccent/10 flex items-center justify-center">
            <svg className="h-5 w-5 text-itiAccent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">Sheets → Local Mirror Sync</h2>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">
          Google Sheets is the live source of truth. The embedded LokiJS database (
          <span className="font-mono">{dbPath}</span>) acts as a local mirror refreshed on demand
          below or by the nightly cron job. Direct DB→Sheets bulk overwrite is intentionally
          disabled to prevent clobbering concurrent sheet edits.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            variant="primary"
            disabled={isRunning}
            onClick={handlePullFromSheets}
            className="w-full sm:w-auto"
          >
            {isRunning ? "Syncing mirror…" : "Pull Sheets → Local Mirror"}
          </Button>
          <p className="text-[11px] text-zinc-500">
            Idempotent refresh: upserts live records and prunes deleted rows from the local mirror.
          </p>
        </div>

        {status && (
          <div
            className={`mt-4 rounded-md border p-3 text-sm font-medium animate-pop ${
              status.ok
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/25 bg-rose-500/10 text-rose-300"
            }`}
            role="alert"
            aria-live="polite"
          >
            {status.message}
          </div>
        )}
      </div>
    </div>
  );
}
