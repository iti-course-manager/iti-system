"use client";

import { useMemo, useState } from "react";
import { RefreshCw, ScrollText, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  ACTIVITY_ACTION_LABELS,
  describeActivity,
  filterActivityEntries,
  type ActivityAction,
  type ActivityEntry,
} from "@/lib/activityLog";

const ACTION_BADGE: Record<ActivityAction, string> = {
  login: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  logout: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  "login-failed": "border-rose-500/30 bg-rose-500/10 text-rose-300",
  download: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  finalize: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  unfinalize: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  allocate: "border-itiAccent/30 bg-itiAccent/10 text-[var(--theme-accent)]",
  kick: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  "interview-status": "border-amber-500/30 bg-amber-500/10 text-amber-300",
  "member-add": "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  "member-remove": "border-rose-500/30 bg-rose-500/10 text-rose-300",
  "member-transfer": "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  "avatar-change": "border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-300",
  "chat-group-archive": "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  "appeal-filed": "border-amber-500/30 bg-amber-500/10 text-amber-300",
  "appeal-decided": "border-violet-500/30 bg-violet-500/10 text-violet-300",
  "system-change": "border-blue-500/30 bg-blue-500/10 text-blue-300",
};

function formatAt(raw: string): string {
  const iso = String(raw || "");
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const utc = d.toISOString();
  return `${utc.slice(0, 10)} ${utc.slice(11, 16)} UTC`;
}

type NotificationLogRow = {
  id: string;
  channel: string;
  kind: string;
  recipientMasked: string;
  status: string;
  error?: string;
  at: string;
};

export function LogsClient({
  entries,
  notificationLogs = [],
}: {
  entries: ActivityEntry[];
  notificationLogs?: NotificationLogRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(100);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const filtered = useMemo(
    () => filterActivityEntries(entries, { query, action, from, to }),
    [entries, query, action, from, to],
  );
  const visible = filtered.slice(0, limit);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.action, (map.get(e.action) ?? 0) + 1);
    return map;
  }, [entries]);

  const refresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 800);
  };

  const actionOptions = Object.entries(ACTIVITY_ACTION_LABELS) as [ActivityAction, string][];

  return (
    <div className="space-y-4">
      {/* Telemetry header */}
      <div className="glass-panel hud-brackets mesh-crimson p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              AUDIT TRAIL // {entries.length} RECENT EVENTS
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
              Activity Logs
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Sign-ins, sign-outs, changes, allocations and downloads. Newest first.
            </p>
          </div>
          <button type="button" onClick={refresh} disabled={isRefreshing} className="btn-ghost h-9 w-fit px-3.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            {isRefreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {(action === "all"
            ? Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8)
            : [[action, counts.get(action) ?? 0]]
          ).map(([act, count]) => (
            <button
              key={String(act)}
              type="button"
              onClick={() => setAction(action === act ? "all" : String(act))}
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-opacity hover:opacity-80 ${
                ACTION_BADGE[act as ActivityAction] ?? "border-white/10 bg-white/5 text-zinc-300"
              }`}
            >
              {ACTIVITY_ACTION_LABELS[act as ActivityAction] ?? act} · {count}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel p-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search actor, round, detail…"
              aria-label="Search activity"
              className="field-dark h-10 pl-9 pr-3 text-xs"
            />
          </div>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            aria-label="Filter by action"
            className="field-dark h-10 text-xs"
          >
            <option value="all">All actions</option>
            {actionOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <label htmlFor="log-from" className="shrink-0 text-[10px] uppercase tracking-wider text-[var(--muted)]">
              From
            </label>
            <input id="log-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="field-dark h-10 text-xs" />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="log-to" className="shrink-0 text-[10px] uppercase tracking-wider text-[var(--muted)]">
              To
            </label>
            <input id="log-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="field-dark h-10 text-xs" />
          </div>
        </div>
        <p className="mt-2 text-[11px] text-[var(--muted)]">
          {filtered.length} matching event{filtered.length === 1 ? "" : "s"} · showing {visible.length}
        </p>
      </div>

      {/* Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-shell text-left">
            <thead className="border-b border-white/[0.06] bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500">
              <tr>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">When</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">Actor</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">Action</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">Round</th>
                <th className="px-4 py-3 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((entry, index) => (
                <tr
                  key={`${entry.at}-${entry.action}-${index}`}
                  className="row-glow border-b border-white/[0.05] transition-colors last:border-0 hover:bg-white/[0.03]"
                >
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] text-zinc-400">{formatAt(entry.at)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-[13px] font-medium text-zinc-200">{entry.actor || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${ACTION_BADGE[entry.action] ?? "border-white/10 bg-white/5 text-zinc-300"}`}>
                      {ACTIVITY_ACTION_LABELS[entry.action] ?? entry.action}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[13px] text-zinc-400">{entry.round || "—"}</td>
                  <td className="px-4 py-3 text-[13px] text-zinc-400" title={entry.detail}>
                    {entry.detail || describeActivity(entry)}
                    {entry.objectType && (
                      <span className="mt-0.5 block font-mono text-[11px] text-zinc-500">
                        {entry.objectType}
                        {entry.objectId ? ` · ${entry.objectId}` : ""}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
                    <ScrollText className="mx-auto h-8 w-8 text-[var(--muted)]" />
                    <p className="mt-2 text-sm font-semibold text-[var(--text)]">No activity matches these filters</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">Clear the search or widen the date range.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > visible.length && (
          <div className="border-t border-white/[0.05] p-3 text-center">
            <button type="button" onClick={() => setLimit((l) => l + 100)} className="btn-ghost h-9 px-4 text-xs">
              Show more ({filtered.length - visible.length} remaining)
            </button>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[var(--panel)]">
        <div className="border-b border-white/[0.05] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--text)]">Notification delivery log</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Latest dispatch attempts (recipients masked). {notificationLogs.length} shown.
          </p>
        </div>
        {notificationLogs.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">No notification deliveries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.05] text-[11px] uppercase tracking-wider text-[var(--muted)]">
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Kind</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {notificationLogs.map((n) => (
                  <tr key={n.id} className="border-b border-white/[0.04]">
                    <td className="whitespace-nowrap px-4 py-3 text-[13px] text-zinc-400">{formatAt(n.at)}</td>
                    <td className="px-4 py-3 text-[13px] text-zinc-300">{n.channel}</td>
                    <td className="px-4 py-3 text-[13px] text-zinc-300">{n.kind}</td>
                    <td className="px-4 py-3 font-mono text-[13px] text-zinc-400">{n.recipientMasked}</td>
                    <td className="px-4 py-3 text-[13px]">
                      <span
                        className={
                          n.status === "sent"
                            ? "text-emerald-300"
                            : n.status === "dry_run"
                              ? "text-amber-300"
                              : "text-rose-300"
                        }
                        title={n.error || undefined}
                      >
                        {n.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
