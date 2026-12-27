"use client";

import { useEffect, useState } from "react";
import { Button, type ButtonStatus } from "@/components/ui/button";
import {
  exportDbBackupAction,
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

type SyncTabStateRow = {
  tab: string;
  direction: string;
  migrated: number;
  status: string;
  error?: string;
  finishedAt: string;
  lastSuccessAt?: string;
};

export function DbSyncPanel({
  dbPath = "./data/iti.db.json",
  syncState = [],
}: {
  dbPath?: string;
  syncState?: SyncTabStateRow[];
}) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [runningKind, setRunningKind] = useState<SyncKind | null>(null);
  const [resultKind, setResultKind] = useState<{ kind: SyncKind; status: Exclude<ButtonStatus, "idle" | "loading"> } | null>(null);
  const isRunning = runningKind !== null;

  useEffect(() => {
    if (!resultKind) return;
    const t = setTimeout(() => setResultKind(null), 1800);
    return () => clearTimeout(t);
  }, [resultKind]);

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
    setResultKind(null);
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
        setResultKind({ kind, status: "success" });
      } else {
        setStatus({ ok: false, message: result.error || `${KIND_LABEL[kind]} failed.` });
        setResultKind({ kind, status: "error" });
      }
    } catch (error: unknown) {
      setStatus({
        ok: false,
        message: error instanceof Error ? error.message : `${KIND_LABEL[kind]} failed unexpectedly.`,
      });
      setResultKind({ kind, status: "error" });
    } finally {
      setRunningKind(null);
    }
  };

  const statusFor = (kind: SyncKind): ButtonStatus => {
    if (runningKind === kind) return "loading";
    if (resultKind?.kind === kind) return resultKind.status;
    return "idle";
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
            status={statusFor("push")}
            onClick={() => void run("push")}
            className="w-full"
          >
            {runningKind === "push" ? "Backing up…" : resultKind?.kind === "push" ? (resultKind.status === "success" ? "Backup done" : "Backup failed") : "Push DB → Sheets"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            status={statusFor("pull")}
            onClick={() => void run("pull")}
            className="w-full"
          >
            {runningKind === "pull" ? "Restoring…" : resultKind?.kind === "pull" ? (resultKind.status === "success" ? "Restore done" : "Restore failed") : "Pull Sheets → DB"}
          </Button>
          <Button
            variant="ghost"
            disabled={isRunning}
            status={statusFor("full")}
            onClick={() => void run("full")}
            className="w-full"
          >
            {runningKind === "full" ? "Syncing…" : resultKind?.kind === "full" ? (resultKind.status === "success" ? "Sync done" : "Sync failed") : "Run Full Sync Job"}
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Button
            variant="ghost"
            disabled={isRunning}
            status={statusFor("migrate")}
            onClick={() => void run("migrate")}
            className="w-full"
          >
            {runningKind === "migrate" ? "Migrating…" : resultKind?.kind === "migrate" ? (resultKind.status === "success" ? "Migration done" : "Migration failed") : "One-time Sheets → DB Migration"}
          </Button>
          <div className="space-y-2">
            <Button
              variant="ghost"
              disabled={isRunning}
              onClick={() => {
                void (async () => {
                  setStatus(null);
                  const res = await exportDbBackupAction();
                  if (!res.success || !res.data) { setStatus({ ok: false, message: res.error || "DB backup export failed." }); return; }
                  const blob = new Blob([JSON.stringify({ exportedAt: res.exportedAt, collections: res.data }, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `iti-db-backup-${new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setStatus({ ok: true, message: "DB backup JSON downloaded." });
                })();
              }}
              className="w-full"
            >
              Download DB backup (JSON)
            </Button>
            <p className="text-[11px] text-zinc-500">
              One-time import from Sheets (left) or download a full DB JSON backup (system admin only).
            </p>
          </div>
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

        <div className="mt-6">
          <h2 className="text-sm font-bold text-[var(--text)]">Last sync per tab</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Recorded on every push/pull run. Refresh the page after a run to see updates.
          </p>
          {syncState.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--muted)]">No sync runs recorded yet — run a push or pull above.</p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl border border-white/[0.06]">
              <table className="min-w-full text-left">
                <thead>
                  <tr className="border-b border-white/[0.05] text-[11px] uppercase tracking-wider text-[var(--muted)]">
                    <th className="px-3 py-2">Direction</th>
                    <th className="px-3 py-2">Tab</th>
                    <th className="px-3 py-2">Rows</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Finished</th>
                  </tr>
                </thead>
                <tbody>
                  {syncState.map((s) => (
                    <tr key={`${s.direction}:${s.tab}`} className="border-b border-white/[0.04]">
                      <td className="px-3 py-2 text-[13px] uppercase text-zinc-300">{s.direction}</td>
                      <td className="px-3 py-2 text-[13px] text-zinc-300">{s.tab}</td>
                      <td className="px-3 py-2 text-[13px] text-zinc-400">{s.migrated}</td>
                      <td className="px-3 py-2 text-[13px]" title={s.error || undefined}>
                        <span className={s.status === "ok" ? "text-emerald-300" : "text-rose-300"}>{s.status}</span>
                        {s.error ? <span className="mt-0.5 block max-w-[280px] truncate text-[11px] text-zinc-500">{s.error}</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[13px] text-zinc-400">{s.finishedAt || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
