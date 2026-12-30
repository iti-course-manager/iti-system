"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Database } from "lucide-react";
import {
  getEnvSettingsAction,
  saveEnvSettingsAction,
  restartServerAction,
} from "./actions";
import { pullFromSheetsAction } from "@/app/(dashboard)/db-sync/actions";
import type { FieldState } from "@/lib/envSettings";

export function SettingsClient() {
  const router = useRouter();
  const [fields, setFields] = useState<FieldState[] | null>(null);
  const [staleKeys, setStaleKeys] = useState<string[]>([]);
  const [isProduction, setIsProduction] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, startSave] = useTransition();
  const [isRestarting, startRestart] = useTransition();

  // DB mirror sync state
  const [syncStatus, setSyncStatus] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const handlePullFromSheets = async () => {
    if (isSyncing) return;
    setSyncStatus(null);
    setIsSyncing(true);
    try {
      const result = await pullFromSheetsAction();
      if (result.success) {
        setSyncStatus({
          text: result.summary
            ? `Refreshed local mirror (${result.summary}).`
            : "Local mirror refreshed from Google Sheets.",
          type: "success",
        });
      } else {
        setSyncStatus({ text: result.error || "Mirror refresh failed.", type: "error" });
      }
    } catch (err) {
      setSyncStatus({
        text: err instanceof Error ? err.message : "Mirror refresh failed unexpectedly.",
        type: "error",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const loadSettings = async () => {
    setLoadError(null);
    try {
      const res = await getEnvSettingsAction();
      if (res.success && res.fields) {
        setFields(res.fields);
        setStaleKeys(res.staleKeys || []);
        setIsProduction(!!res.isProduction);
        const initial: Record<string, string> = {};
        for (const f of res.fields) {
          if (f.def.kind !== "secret") initial[f.def.key] = f.display;
        }
        setValues(initial);
      } else {
        setLoadError(res.error || "Failed to load settings");
      }
    } catch {
      setLoadError("Network error while loading settings.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    void getEnvSettingsAction()
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.fields) {
          setFields(res.fields);
          setStaleKeys(res.staleKeys || []);
          setIsProduction(!!res.isProduction);
          const initial: Record<string, string> = {};
          for (const f of res.fields) {
            if (f.def.kind !== "secret") initial[f.def.key] = f.display;
          }
          setValues(initial);
        } else {
          setLoadError(res.error || "Failed to load settings");
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError("Network error while loading settings.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = () => {
    setSaveMsg(null);
    setFieldErrors({});
    startSave(async () => {
      try {
        const res = await saveEnvSettingsAction(values);
        if (res.success) {
          setSaveMsg({
            text: `Saved ${res.updated?.length || 0} setting(s). Restart the server to apply.`,
            type: "success",
          });
          setStaleKeys(res.staleKeys || []);
          setValues((prev) => {
            const next = { ...prev };
            for (const f of fields || []) {
              if (f.def.kind === "secret") next[f.def.key] = "";
            }
            return next;
          });
        } else {
          setFieldErrors(res.errors || {});
          setSaveMsg({ text: res.error || "Validation failed", type: "error" });
        }
      } catch {
        setSaveMsg({ text: "Network error while saving settings.", type: "error" });
      }
    });
  };

  const handleRestart = () => {
    if (!window.confirm("Restart the server now? The page will go down for a few seconds.")) return;
    startRestart(async () => {
      try {
        const res = await restartServerAction();
        if (!res.success) {
          setSaveMsg({ text: res.error || "Failed to restart", type: "error" });
        } else {
          setSaveMsg({ text: "Restarting… if the site is not back in ~20s, run npm run dev manually.", type: "success" });
        }
      } catch {
        setSaveMsg({ text: "Restart triggered — reconnecting shortly…", type: "success" });
      }
    });
  };

  if (loadError) {
    return (
      <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-300 animate-pop">
        {loadError}
      </p>
    );
  }

  if (!fields) {
    return <p className="glass-panel p-4 text-sm text-zinc-500">Loading settings…</p>;
  }

  return (
    <div className="space-y-4">
      {staleKeys.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 animate-pop">
          <p className="text-sm font-semibold text-amber-200">Restart required to apply saved changes</p>
          <p className="mt-1 font-mono text-xs text-amber-300/80">{staleKeys.join(", ")}</p>
          {!isProduction && (
            <button
              onClick={handleRestart}
              disabled={isRestarting}
              className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-100 transition-all duration-150 hover:bg-amber-500/25 active:scale-[0.98] disabled:opacity-50"
            >
              {isRestarting ? "Restarting…" : "Restart now"}
            </button>
          )}
        </div>
      )}

      <div className="glass-panel noise-overlay p-4 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)] md:p-6">
        <h2 className="text-base font-bold tracking-tight text-zinc-100">Environment Settings</h2>
        <p className="mt-1 text-[13px] text-zinc-500">
          Writes to <span className="font-mono">.env.local</span> (a backup is kept as{" "}
          <span className="font-mono">.env.local.bak</span>). Credentials and private keys are never
          shown or editable here — rotate those by editing the file directly.
        </p>

        <div className="mt-4 space-y-4">
          {fields.map((f) => (
            <div key={f.def.key}>
              <label htmlFor={`env-${f.def.key}`} className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                {f.def.label}
                {staleKeys.includes(f.def.key) && (
                  <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium normal-case text-amber-300">
                    restart needed
                  </span>
                )}
              </label>
              {f.def.kind === "secret" ? (
                <input
                  id={`env-${f.def.key}`}
                  type="password"
                  autoComplete="new-password"
                  placeholder={f.display === "Not set" ? "Not set — enter a value" : `Current: ${f.display} (blank keeps it)`}
                  value={values[f.def.key] || ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.def.key]: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 font-mono text-sm text-zinc-200 outline-none transition-all duration-150 placeholder:text-zinc-600 hover:border-white/15 focus:border-itiAccent"
                />
              ) : (
                <input
                  id={`env-${f.def.key}`}
                  type="text"
                  value={values[f.def.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.def.key]: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 font-mono text-sm text-zinc-200 outline-none transition-all duration-150 placeholder:text-zinc-600 hover:border-white/15 focus:border-itiAccent"
                />
              )}
              <p className="mt-1 text-xs text-zinc-600">{f.def.hint}</p>
              {fieldErrors[f.def.key] && (
                <p className="mt-1 text-xs text-rose-300">{fieldErrors[f.def.key]}</p>
              )}
            </div>
          ))}
        </div>

        {saveMsg && (
          <p className={`mt-4 rounded-xl border p-3 text-sm font-medium animate-pop ${saveMsg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
            {saveMsg.text}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="btn-blood px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {isSaving ? "Saving…" : "Save Settings"}
          </button>
          {!isProduction && (
            <button
              onClick={handleRestart}
              disabled={isRestarting}
              className="btn-ghost px-4 py-2.5 text-sm disabled:opacity-50"
            >
              {isRestarting ? "Restarting…" : "Restart server"}
            </button>
          )}
          <button
            onClick={() => {
              void loadSettings();
              router.refresh();
            }}
            className="btn-ghost px-4 py-2.5 text-sm text-zinc-400"
          >
            Recheck status
          </button>
        </div>
      </div>

      {/* Local DB ↔ Sheets Backup Sync Panel */}
      <div className="glass-panel noise-overlay p-4 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)] md:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Database className="h-5 w-5 text-itiAccent" />
          <h2 className="text-base font-bold tracking-tight text-zinc-100">Database &amp; Sheets Backup Sync</h2>
        </div>
        <p className="mb-4 mt-1 text-[13px] text-zinc-500">
          The embedded LokiJS database (<span className="font-mono">./data/iti.db.json</span>) is
          the live source of truth for app-managed data, while Google Sheets acts as the dual-written
          backup mirror (and intake source for Google Form responses). Use this button to pull the
          latest state from Google Sheets into the database when needed.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handlePullFromSheets}
            className="btn-blood h-10 shrink-0 px-4 text-sm disabled:opacity-50"
          >
            {isSyncing ? "Syncing from Sheets…" : "Pull Sheets → DB"}
          </button>
          <p className="text-xs text-zinc-500">
            Idempotent restore/refresh: upserts records from Google Sheets and prunes deleted rows.
          </p>
        </div>
        {syncStatus && (
          <div
            className={`mt-4 rounded-xl border p-3 text-sm font-medium animate-pop ${syncStatus.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}
            role="alert"
            aria-live="polite"
          >
            {syncStatus.text}
          </div>
        )}
      </div>
    </div>
  );
}
