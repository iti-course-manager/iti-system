"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  pushToSheetsAction,
  pullFromSheetsAction,
  runSyncJobAction,
  migrateFromSheetsAction,
} from "./actions";

type SyncStatus = {
  ok: boolean;
  message: string;
};

export function DbSyncPanel() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [migrationResult, setMigrationResult] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);

  const handlePushToSheets = async () => {
    setIsRunning(true);
    setStatus(null);
    try {
      const result = await pushToSheetsAction();
      if (result.success) {
        const msg = `Pushed ${result.summary} collections to Sheets.`;
        setLastResult(msg);
        setStatus({ ok: true, message: msg });
      } else {
        const msg = result.error || "Push failed.";
        setLastResult(msg);
        setStatus({ ok: false, message: msg });
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handlePullFromSheets = async () => {
    setIsRunning(true);
    setStatus(null);
    try {
      const result = await pullFromSheetsAction();
      if (result.success) {
        const msg = `Pulled ${result.summary} collections from Sheets.`;
        setLastResult(msg);
        setStatus({ ok: true, message: msg });
      } else {
        const msg = result.error || "Pull failed.";
        setLastResult(msg);
        setStatus({ ok: false, message: msg });
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleRunSyncJob = async () => {
    setIsRunning(true);
    setStatus(null);
    try {
      const result = await runSyncJobAction();
      if (result.success) {
        const msg = `Sync job ran: ${result.summary || "done"}.`;
        setLastResult(msg);
        setStatus({ ok: true, message: msg });
      } else {
        const msg = result.error || "Sync job failed.";
        setLastResult(msg);
        setStatus({ ok: false, message: msg });
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleMigrate = async () => {
    setIsMigrating(true);
    try {
      const result = await migrateFromSheetsAction();
      if (result.success) {
        setMigrationResult(result.summary || "Migration complete.");
      } else {
        setMigrationResult(result.error || "Migration failed.");
      }
    } catch (error: unknown) {
      setMigrationResult(
        `Migration failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsMigrating(false);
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
          <h2 className="text-sm font-semibold text-zinc-100">Database ↔ Sheets Sync</h2>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">
          The embedded DB ({process.env.DB_PATH || "./data/iti.db.json"}) is the
          live source of truth. Google Sheets is a synchronized mirror. Use the
          buttons below to push DB→Sheets or pull Sheets→DB. Admin and
          system_admin only.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Button
            variant="primary"
            disabled={isRunning}
            onClick={handlePushToSheets}
            className="w-full"
          >
            {isRunning ? "Working…" : "Push DB → Sheets"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            onClick={handlePullFromSheets}
            className="w-full"
          >
            {isRunning ? "Working…" : "Pull Sheets → DB"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            onClick={handleRunSyncJob}
            className="w-full"
          >
            {isRunning ? "Working…" : "Run Full Sync Job"}
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Button
            variant="ghost"
            disabled={isMigrating}
            onClick={handleMigrate}
            className="w-full"
          >
            {isMigrating ? "Migrating…" : "One-time Sheets → DB Migration"}
          </Button>
          <p className="text-[11px] text-zinc-500 col-span-2">
            One-time import of all existing Sheets data into the DB. Safe to
            re-run (idempotent upserts).
          </p>
        </div>

        {status && (
          <div
            className={`rounded-md border p-3 text-sm font-medium animate-pop ${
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

        {lastResult && !status && (
          <div className="rounded-md border border-white/10 bg-black/30 p-3 text-sm text-zinc-300">
            {lastResult}
          </div>
        )}

        {migrationResult && (
          <div className="rounded-md border border-white/10 bg-black/30 p-3 text-sm text-zinc-300 mt-3">
            {migrationResult}
          </div>
        )}
      </div>
    </div>
  );
}
