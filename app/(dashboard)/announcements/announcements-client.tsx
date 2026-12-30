"use client";

import { useMemo, useState, useTransition } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Bell, Check, Megaphone, Pin, Send, Archive, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Announcement } from "@/lib/announcements";
import { archiveAnnouncementAction, createAnnouncementAction, markAnnouncementReadAction } from "./actions";

type SimpleUser = { email: string; name: string; role: string };
const ROLE_OPTIONS = [
  { value: "system_admin", label: "System Admins" },
  { value: "admin", label: "Admins" },
  { value: "instructor", label: "Instructors" },
  { value: "coordinator", label: "Coordinators" },
] as const;

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function AnnouncementsClient({
  announcements,
  readIds,
  canManage,
  users,
}: {
  announcements: Announcement[];
  readIds: string[];
  canManage: boolean;
  users: SimpleUser[];
}) {
  const reduceMotion = useReducedMotion();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const [draft, setDraft] = useState({
    title: "",
    body: "",
    audienceAll: false,
    roles: [] as string[],
    emails: [] as string[],
    pinned: false,
    expiresAt: "",
  });

  const visible = useMemo(() => {
    const list = filter === "unread" ? announcements.filter((a) => !readSet.has(a.id)) : announcements;
    return list;
  }, [announcements, filter, readSet]);

  function toggleRole(role: string) {
    setDraft((d) => ({ ...d, roles: d.roles.includes(role) ? d.roles.filter((r) => r !== role) : [...d.roles, role] }));
  }
  function toggleEmail(email: string) {
    const e = email.toLowerCase();
    setDraft((d) => ({ ...d, emails: d.emails.includes(e) ? d.emails.filter((x) => x !== e) : [...d.emails, e] }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await createAnnouncementAction(draft);
      if (!res.success) { setMsg({ text: res.error || "Failed to publish.", type: "error" }); return; }
      setMsg({ text: "Announcement published.", type: "success" });
      setDraft({ title: "", body: "", audienceAll: false, roles: [], emails: [], pinned: false, expiresAt: "" });
    });
  }

  async function markRead(id: string) {
    startTransition(async () => { await markAnnouncementReadAction(id); });
  }
  async function archive(id: string) {
    if (!confirm("Archive this announcement? It will disappear from users' feeds.")) return;
    startTransition(async () => {
      const res = await archiveAnnouncementAction(id);
      if (!res.success) setMsg({ text: res.error || "Failed to archive.", type: "error" });
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[420px_minmax(0,1fr)]">
      {canManage && (
        <form onSubmit={submit} className="glass-panel p-5 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[var(--theme-accent)]" />
            <h2 className="text-sm font-bold text-[var(--text)]">New announcement</h2>
          </div>
          {msg && <p className={`rounded-xl border px-3 py-2 text-sm ${msg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>}
          <input className="field-dark" placeholder="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
          <textarea className="field-dark" rows={5} placeholder="Write the announcement..." value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} required />

          <label className="flex items-center gap-2 text-sm text-[var(--text)]">
            <input type="checkbox" checked={draft.audienceAll} onChange={(e) => setDraft({ ...draft, audienceAll: e.target.checked })} />
            Everyone (all roles)
          </label>

          {!draft.audienceAll && (
            <>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Target roles</p>
                <div className="flex flex-wrap gap-2">
                  {ROLE_OPTIONS.map((r) => {
                    const active = draft.roles.includes(r.value);
                    return (
                      <button key={r.value} type="button" onClick={() => toggleRole(r.value)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${active ? "border-itiAccent/40 bg-itiAccent/15 text-[var(--theme-accent)]" : "border-[var(--border-subtle)] text-[var(--muted)] hover:text-[var(--text)]"}`}>
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Target specific people</p>
                <div className="max-h-40 overflow-auto rounded-xl border border-[var(--border-subtle)] p-2 space-y-1">
                  {users.map((u) => (
                    <label key={u.email} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text)] hover:bg-white/[0.03]">
                      <input type="checkbox" checked={draft.emails.includes(u.email.toLowerCase())} onChange={() => toggleEmail(u.email)} />
                      <span className="truncate">{u.name}</span>
                      <span className="ml-auto text-[10px] text-[var(--muted)]">{u.role}</span>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-sm text-[var(--text)]">
              <input type="checkbox" checked={draft.pinned} onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })} />
              Pin
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-[var(--muted)]">Expires (optional)</span>
              <input type="datetime-local" className="field-dark" value={draft.expiresAt} onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })} />
            </label>
          </div>

          <Button type="submit" disabled={isPending}><Send className="h-4 w-4" /> {isPending ? "Publishing..." : "Publish announcement"}</Button>
        </form>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="isolate inline-flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] p-1">
            {(["all", "unread"] as const).map((f) => {
              const active = filter === f;
              return (
                <button key={f} type="button" onClick={() => setFilter(f)} className={`relative rounded-lg px-3 py-2 text-xs font-semibold ${active ? "text-[var(--theme-accent)]" : "text-[var(--muted)]"}`}>
                  {active && <motion.span layoutId="ann-filter" className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30" transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }} />}
                  {f === "all" ? `All (${announcements.length})` : `Unread (${announcements.filter((a) => !readSet.has(a.id)).length})`}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[var(--muted)]">{visible.length} shown</p>
        </div>

        {visible.length === 0 ? (
          <div className="glass-panel p-8 text-center text-sm text-[var(--muted)]">
            <Bell className="mx-auto mb-2 h-8 w-8 opacity-40" />
            No announcements.
          </div>
        ) : visible.map((a) => {
          const unread = !readSet.has(a.id);
          return (
            <article key={a.id} className={`glass-panel p-5 ${unread ? "ring-1 ring-itiAccent/25" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.pinned && <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300"><Pin className="h-3 w-3" />Pinned</span>}
                    {unread && <span className="rounded-full bg-itiAccent/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--theme-accent)]">New</span>}
                    <h3 className="text-base font-bold text-[var(--text)]">{a.title}</h3>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">By {a.createdByName || a.createdByEmail} · {formatUtcTimestamp(a.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {unread && <Button type="button" variant="ghost" onClick={() => markRead(a.id)} disabled={isPending}><Check className="h-4 w-4" /> Read</Button>}
                  {canManage && <button type="button" onClick={() => archive(a.id)} className="rounded-lg border border-white/10 p-2 text-[var(--muted)] hover:text-rose-300" title="Archive" aria-label="Archive announcement"><Archive className="h-4 w-4" /></button>}
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]/90">{a.body}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[var(--muted)]">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5"><Users className="h-3 w-3" />{a.audience.audienceAll ? "Everyone" : [...a.audience.roles, ...a.audience.emails.map((e) => e)].join(", ") || "No audience"}</span>
                {a.expiresAt && <span className="rounded-full border border-white/10 px-2 py-0.5">Expires: {formatUtcTimestamp(a.expiresAt)}</span>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
