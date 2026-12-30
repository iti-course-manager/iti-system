"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { BookOpen, CheckCircle2, Clock, Download, GraduationCap, MapPin, Plus, Printer, Trash2, Users } from "lucide-react";
import { UserAvatar, avatarUrlFor } from "@/components/ui/user-avatar";
import { isTestAccount } from "@/lib/userProfile";
import { Button } from "@/components/ui/button";
import { saveManualTaskAction, deleteManualTaskAction } from "./actions";
import type { ManualTask } from "@/lib/manualTasks";

export type PersonRef = { email: string; name: string; role: string; avatar: string };
export type LiveBoardRound = {
  round: string; course: string; scheduleTime: string; hall: string;
  instructors: PersonRef[]; coordinators: PersonRef[]; status: "ongoing";
};
export type LiveBoardUserCard = {
  email: string; name: string; role: string; avatar: string; phone: string;
  assignedRounds: Array<{ round: string; course: string; scheduleTime: string; hall: string }>;
  manualTasks: ManualTask[];
  studentEnrollments: Array<{ round: string; course: string; status: string }>;
};

function pill(status: string) {
  if (status === "done") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  if (status === "in_progress") return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-white/10 bg-white/5 text-[var(--muted)]";
}

export function LiveBoardClient({ rounds, users, manualTasks, canManage }: { rounds: LiveBoardRound[]; users: LiveBoardUserCard[]; manualTasks: ManualTask[]; canManage: boolean }) {
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab");
  const [tab, setTabState] = useState<"courses" | "people" | "tasks">(
    initialTab === "people" || initialTab === "tasks" ? initialTab : "courses",
  );
  const [hideTestPeople, setHideTestPeopleState] = useState(
    () => searchParams.get("hideTest") === "1",
  );
  const setTab = (next: "courses" | "people" | "tasks") => {
    setTabState(next);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", next);
      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
    }
  };
  const setHideTestPeople = (next: boolean) => {
    setHideTestPeopleState(next);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (next) params.set("hideTest", "1"); else params.delete("hideTest");
      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    }
  };
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState({ title: "", details: "", course: "", round: "", when: "", assignees: [] as string[], status: "open" });

  const filteredUsers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return users.filter((u) => {
      if (hideTestPeople && isTestAccount(u.email)) return false;
      if (!q) return true;
      return [u.name, u.email, u.role, ...u.assignedRounds.map((r) => r.round), ...u.manualTasks.map((t) => t.title)].join(" ").toLowerCase().includes(q);
    });
  }, [users, filter, hideTestPeople]);

  function toggleAssignee(email: string) {
    setDraft((d) => ({ ...d, assignees: d.assignees.includes(email) ? d.assignees.filter((e) => e !== email) : [...d.assignees, email] }));
  }

  async function submitTask(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await saveManualTaskAction(draft);
        if (!res.success) { setMsg(res.error || "Failed to save task."); return; }
        setMsg("Task saved.");
        setDraft({ title: "", details: "", course: "", round: "", when: "", assignees: [], status: "open" });
      } catch (err) {
        setMsg(err instanceof Error ? err.message : "Failed to save task.");
      }
    });
  }

  async function removeTask(id: string) {
    if (!confirm("Delete this task?")) return;
    startTransition(async () => {
      try {
        const res = await deleteManualTaskAction(id);
        if (!res.success) setMsg(res.error || "Failed to delete task.");
      } catch (err) {
        setMsg(err instanceof Error ? err.message : "Failed to delete task.");
      }
    });
  }

  async function markDone(task: ManualTask) {
    startTransition(async () => {
      try {
        const res = await saveManualTaskAction({ ...task, status: task.status === "done" ? "open" : "done" });
        if (!res.success) setMsg(res.error || "Failed to update task.");
      } catch (err) {
        setMsg(err instanceof Error ? err.message : "Failed to update task.");
      }
    });
  }

  const tabs = [
    { id: "courses" as const, label: `Ongoing Courses (${rounds.length})` },
    { id: "people" as const, label: `People (${users.length})` },
    { id: "tasks" as const, label: `Manual Tasks (${manualTasks.length})` },
  ];

  function exportCsv() {
    const rows: string[][] = [["Section", "Name", "Role/Course", "Round", "Time", "Hall", "Status/Details"]];
    for (const r of rounds) {
      rows.push(["Ongoing Course", r.round, r.course, r.round, r.scheduleTime || "", r.hall || "", `Instructors: ${r.instructors.map((p) => p.name).join("; ") || "-"} | Coordinators: ${r.coordinators.map((p) => p.name).join("; ") || "-"}`]);
    }
    for (const u of users) {
      const roundTasks = u.assignedRounds.map((r) => `${r.round}${r.scheduleTime ? ` (${r.scheduleTime})` : ""}${r.hall ? ` [${r.hall}]` : ""}`).join("; ");
      const manual = u.manualTasks.map((t) => `${t.title}${t.when ? ` (${t.when})` : ""} [${t.status}]`).join("; ");
      const student = u.studentEnrollments.map((e) => `${e.course || e.round}${e.status ? ` (${e.status})` : ""}`).join("; ");
      rows.push(["Person", u.name, u.role, roundTasks, "", "", [manual ? `Manual: ${manual}` : "", student ? `Student: ${student}` : ""].filter(Boolean).join(" | ") || "-"]);
    }
    for (const t of manualTasks) {
      rows.push(["Manual Task", t.title, t.course || "", t.round || "", t.when || "", "", `${t.status} | Assignees: ${t.assignees.join("; ") || "-"}`]);
    }
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "live-board-report.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-[var(--text)] print:hidden">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="isolate inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] p-1">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${active ? "text-[var(--theme-accent)]" : "text-[var(--muted)] hover:text-[var(--text)]"}`}>
                {active && <motion.span layoutId="live-board-tab" className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30" transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }} />}
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print report
          </Button>
        </div>
      </div>

      {tab === "courses" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 print:hidden">
          {rounds.length === 0 ? <div className="glass-panel p-6 text-sm text-[var(--muted)]">No ongoing rounds.</div> : rounds.map((r) => (
            <div key={r.round} className="glass-panel hud-ring mesh-ghost p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">{r.course}</p>
                  <h3 className="mt-1 text-base font-bold text-[var(--text)]">{r.round}</h3>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">Ongoing</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3"><p className="flex items-center gap-1.5 text-[var(--muted)]"><Clock className="h-3.5 w-3.5" /> Time</p><p className="mt-1 font-medium text-[var(--text)]">{r.scheduleTime || "—"}</p></div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3"><p className="flex items-center gap-1.5 text-[var(--muted)]"><MapPin className="h-3.5 w-3.5" /> Hall</p><p className="mt-1 font-medium text-[var(--text)]">{r.hall || "—"}</p></div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Instructors</p>
                <div className="flex flex-wrap gap-2">{r.instructors.length ? r.instructors.map((p) => <Link key={p.email} href={`/admin/users/${encodeURIComponent(p.email).replace(/\./g, '%2E')}`} prefetch={false} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-[var(--text)] hover:border-itiAccent/30 hover:text-[var(--theme-accent)]"><UserAvatar name={p.name} src={avatarUrlFor(p.avatar)} size="sm" />{p.name}</Link>) : <span className="text-xs text-[var(--muted)]">—</span>}</div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Coordinators</p>
                <div className="flex flex-wrap gap-2">{r.coordinators.length ? r.coordinators.map((p) => <Link key={p.email} href={`/admin/users/${encodeURIComponent(p.email).replace(/\./g, '%2E')}`} prefetch={false} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-[var(--text)] hover:border-itiAccent/30 hover:text-[var(--theme-accent)]"><UserAvatar name={p.name} src={avatarUrlFor(p.avatar)} size="sm" />{p.name}</Link>) : <span className="text-xs text-[var(--muted)]">—</span>}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "people" && (
        <div className="space-y-4 print:hidden">
          <div className="flex flex-wrap items-end gap-3">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search people / task / round..." className="field-dark max-w-md" />
            <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-2)] px-3 py-2.5 text-sm text-[var(--text)]">
              <input type="checkbox" checked={hideTestPeople} onChange={(e) => setHideTestPeople(e.target.checked)} className="h-4 w-4 accent-[var(--theme-accent)]" />
              Hide test accounts
            </label>
            <span className="text-[11px] text-[var(--muted)] self-center">Showing <span className="font-semibold text-[var(--text)]">{filteredUsers.length}</span> of {users.length}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredUsers.map((u) => (
              <div key={u.email} className="glass-panel p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <Link href={`/admin/users/${encodeURIComponent(u.email).replace(/\./g, '%2E')}`} prefetch={false} className="shrink-0">
                    <UserAvatar name={u.name} src={avatarUrlFor(u.avatar)} size="md" />
                  </Link>
                  <div className="min-w-0">
                    <Link href={`/admin/users/${encodeURIComponent(u.email).replace(/\./g, '%2E')}`} prefetch={false} className="truncate text-sm font-bold text-[var(--text)] hover:text-[var(--theme-accent)] hover:underline underline-offset-2 block">
                      {u.name}
                    </Link>
                    <p className="truncate text-[11px] text-[var(--muted)]">{u.role} · {u.email}</p>
                  </div>
                </div>
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"><BookOpen className="h-3.5 w-3.5" /> Course tasks (assigned rounds)</p>
                  <div className="space-y-2">
                    {u.assignedRounds.length ? u.assignedRounds.map((r) => (
                      <div key={r.round} className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] px-3 py-2 text-xs">
                        <div className="font-medium text-[var(--text)]">{r.round}</div>
                        <div className="mt-0.5 text-[var(--muted)]">{r.scheduleTime || "No time set"}{r.hall ? ` · Hall ${r.hall}` : ""}</div>
                      </div>
                    )) : <p className="text-xs text-[var(--muted)]">No assigned rounds.</p>}
                  </div>
                </div>
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"><CheckCircle2 className="h-3.5 w-3.5" /> Manual tasks</p>
                  <div className="space-y-2">
                    {u.manualTasks.length ? u.manualTasks.map((t) => (
                      <div key={t.id} className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2"><span className="font-medium text-[var(--text)]">{t.title}</span><span className={`rounded-full border px-2 py-0.5 text-[10px] ${pill(t.status)}`}>{t.status}</span></div>
                        <div className="mt-0.5 text-[var(--muted)]">{t.when || "No time"}{t.course ? ` · ${t.course}` : ""}{t.round ? ` · ${t.round}` : ""}</div>
                      </div>
                    )) : <p className="text-xs text-[var(--muted)]">No manual tasks.</p>}
                  </div>
                </div>
                {u.studentEnrollments.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"><GraduationCap className="h-3.5 w-3.5" /> Also enrolled as student</p>
                    <div className="flex flex-wrap gap-2">
                      {u.studentEnrollments.map((e, i) => <span key={i} className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1 text-[10px] font-medium text-sky-300">{e.course || e.round || "Course"}{e.status ? ` · ${e.status}` : ""}</span>)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)] print:hidden">
          <form onSubmit={submitTask} className="glass-panel p-5 space-y-3 print:hidden">
            <h3 className="text-sm font-bold text-[var(--text)]">Assign manual task</h3>
            <input className="field-dark" placeholder="Task title (e.g. Help today in this exam)" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
            <textarea className="field-dark" rows={3} placeholder="Details" value={draft.details} onChange={(e) => setDraft({ ...draft, details: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className="field-dark" placeholder="Course (optional)" value={draft.course} onChange={(e) => setDraft({ ...draft, course: e.target.value })} />
              <input className="field-dark" placeholder="Round (optional)" value={draft.round} onChange={(e) => setDraft({ ...draft, round: e.target.value })} />
            </div>
            <input className="field-dark" placeholder="Time / when (e.g. Today 10:00 AM)" value={draft.when} onChange={(e) => setDraft({ ...draft, when: e.target.value })} />
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Assign to</p>
              <div className="max-h-40 overflow-auto rounded-xl border border-[var(--border-subtle)] p-2 space-y-1">
                {users.map((u) => (
                  <label key={u.email} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text)] hover:bg-white/[0.03]">
                    <input type="checkbox" checked={draft.assignees.includes(u.email.toLowerCase())} onChange={() => toggleAssignee(u.email.toLowerCase())} />
                    <span className="truncate">{u.name}</span>
                    <span className="ml-auto text-[10px] text-[var(--muted)]">{u.role}</span>
                  </label>
                ))}
              </div>
            </div>
            <Button type="submit" disabled={isPending || !canManage}><Plus className="h-4 w-4" /> {isPending ? "Saving..." : "Create task"}</Button>
            {!canManage && <p className="text-xs text-[var(--muted)]">Only admins can create tasks.</p>}
          </form>

          <div className="space-y-3">
            {manualTasks.length === 0 ? <div className="glass-panel p-6 text-sm text-[var(--muted)]">No manual tasks yet.</div> : manualTasks.map((t) => (
              <div key={t.id} className="glass-panel p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-[var(--text)]">{t.title}</h4>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${pill(t.status)}`}>{t.status}</span>
                  </div>
                  {t.details && <p className="mt-1 text-xs text-[var(--muted)]">{t.details}</p>}
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[var(--muted)]">
                    {t.when && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{t.when}</span>}
                    {t.course && <span>{t.course}</span>}
                    {t.round && <span>{t.round}</span>}
                    <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{t.assignees.length ? t.assignees.join(", ") : "Unassigned"}</span>
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button type="button" variant="outline" onClick={() => markDone(t)} disabled={isPending}>{t.status === "done" ? "Reopen" : "Done"}</Button>
                    <button type="button" onClick={() => removeTask(t.id)} disabled={isPending} aria-label={`Delete task ${t.title}`} title="Delete task" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="hidden print:block space-y-6 text-black">
        <div>
          <h2 className="text-lg font-bold">Ongoing Courses</h2>
          <table className="mt-2 w-full border-collapse text-xs"><thead><tr><th className="border p-1 text-left">Course</th><th className="border p-1 text-left">Round</th><th className="border p-1 text-left">Time</th><th className="border p-1 text-left">Hall</th><th className="border p-1 text-left">Instructors</th><th className="border p-1 text-left">Coordinators</th></tr></thead><tbody>
            {rounds.map((r) => (<tr key={r.round}><td className="border p-1">{r.course}</td><td className="border p-1">{r.round}</td><td className="border p-1">{r.scheduleTime || "—"}</td><td className="border p-1">{r.hall || "—"}</td><td className="border p-1">{r.instructors.map((p)=>p.name).join(", ") || "—"}</td><td className="border p-1">{r.coordinators.map((p)=>p.name).join(", ") || "—"}</td></tr>))}
          </tbody></table>
        </div>
        <div>
          <h2 className="text-lg font-bold">System Users &amp; Tasks</h2>
          <table className="mt-2 w-full border-collapse text-xs"><thead><tr><th className="border p-1 text-left">Name</th><th className="border p-1 text-left">Role</th><th className="border p-1 text-left">Course/Round Tasks</th><th className="border p-1 text-left">Manual Tasks</th><th className="border p-1 text-left">Student Enrollments</th></tr></thead><tbody>
            {users.map((u) => (<tr key={u.email}><td className="border p-1">{u.name}<div className="text-[10px] text-zinc-600">{u.email}</div></td><td className="border p-1">{u.role}</td><td className="border p-1">{u.assignedRounds.map((r)=>`${r.round}${r.scheduleTime?` (${r.scheduleTime})`:""}${r.hall?` [${r.hall}]`:""}`).join("; ") || "—"}</td><td className="border p-1">{u.manualTasks.map((t)=>`${t.title}${t.when?` (${t.when})`:""} [${t.status}]`).join("; ") || "—"}</td><td className="border p-1">{u.studentEnrollments.map((e)=>`${e.course||e.round}${e.status?` (${e.status})`:""}`).join("; ") || "—"}</td></tr>))}
          </tbody></table>
        </div>
        <div>
          <h2 className="text-lg font-bold">Manual Tasks</h2>
          <table className="mt-2 w-full border-collapse text-xs"><thead><tr><th className="border p-1 text-left">Task</th><th className="border p-1 text-left">When</th><th className="border p-1 text-left">Course/Round</th><th className="border p-1 text-left">Assignees</th><th className="border p-1 text-left">Status</th></tr></thead><tbody>
            {manualTasks.map((t) => (<tr key={t.id}><td className="border p-1">{t.title}{t.details ? ` — ${t.details}` : ""}</td><td className="border p-1">{t.when || "—"}</td><td className="border p-1">{[t.course,t.round].filter(Boolean).join(" / ") || "—"}</td><td className="border p-1">{t.assignees.join(", ") || "—"}</td><td className="border p-1">{t.status}</td></tr>))}
          </tbody></table>
        </div>
      </div>
    </div>
  );
}
