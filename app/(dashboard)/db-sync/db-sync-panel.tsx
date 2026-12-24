"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  migrateFromSheetsAction,
  pullFromSheetsAction,
  pushToSheetsAction,
  runSyncJobAction,
} from "./actions";

type SyncStatus = {
  ok: boolean;
  message: string;
};

type SyncKind = "push" | "pull" | "full" | "migrate";

const KIND_LABEL: Record<SyncKind, string> = {
  push: "Push DB → Sheets",
  pull: "Pull Sheets → DB",
  full: "Run Full Sync Job",
  migrate: "Sheets → DB Migration",
};

export function DbSyncPanel({ dbPath = "./data/iti.db.json" }: { dbPath?: string }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [runningKind, setRunningKind] = useState<SyncKind | null>(null);
  const isRunning = runningKind !== null;

  const run = async (kind: SyncKind) => {
    if (isRunning) return;
    // Both directions overwrite the destination — confirm first.
    if (kind === "push" || kind === "full") {
      if (!window.confirm("Overwrite the Google Sheets backup with the current DB contents?")) return;
    }
    if (kind === "pull" || kind === "migrate") {
      if (!window.confirm("Overwrite the local DB with the Google Sheets backup contents? Unsaved DB-only changes will be lost.")) return;
    }
    setRunningKind(kind);
    setStatus(null);
    try {
      const action =
        kind === "push"
          ? pushToSheetsAction
          : kind === "pull"
            ? pullFromSheetsAction
            : kind === "full"
              ? runSyncJobAction
              : migrateFromSheetsAction;
      const result = await action();
      if (result.success) {
        setStatus({
          ok: true,
          message: result.summary
            ? `${KIND_LABEL[kind]} completed (${result.summary}).`
            : `${KIND_LABEL[kind]} completed.`,
        });
      } else {
        setStatus({ ok: false, message: result.error || `${KIND_LABEL[kind]} failed.` });
      }
    } catch (error: unknown) {
      setStatus({
        ok: false,
        message: error instanceof Error ? error.message : `${KIND_LABEL[kind]} failed unexpectedly.`,
      });
    } finally {
      setRunningKind(null);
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
          <h2 className="text-sm font-semibold text-zinc-100">Database ↔ Sheets Backup Sync</h2>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">
          The embedded LokiJS database (<span className="font-mono">{dbPath}</span>) is the live
          source of truth — every save lands there first. Google Sheets is the backup:{" "}
          <strong>Push DB → Sheets</strong> overwrites the backup with current DB contents (also
          run nightly at 2:00 AM). <strong>Pull Sheets → DB</strong> restores the DB from the
          backup and overwrites local data. Admin and system_admin only.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Button
            variant="primary"
            disabled={isRunning}
            onClick={() => void run("push")}
            className="w-full"
          >
            {runningKind === "push" ? "Backing up…" : "Push DB → Sheets"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            onClick={() => void run("pull")}
            className="w-full"
          >
            {runningKind === "pull" ? "Restoring…" : "Pull Sheets → DB"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            onClick={() => void run("full")}
            className="w-full"
          >
            {runningKind === "full" ? "Syncing…" : "Run Full Sync Job"}
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Button
            variant="ghost"
            disabled={isRunning}
            onClick={() => void run("migrate")}
            className="w-full"
          >
            {runningKind === "migrate" ? "Migrating…" : "One-time Sheets → DB Migration"}
          </Button>
          <p className="text-[11px] text-zinc-500">
            One-time import of all existing Sheets data into the DB (initial seeding or full
            restore from backup). Safe to re-run (idempotent upserts).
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
