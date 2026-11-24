"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, UserRound, X } from "lucide-react";
import { getStudentCareerAction } from "@/app/(dashboard)/student/actions";
import type { StudentCareer } from "@/lib/studentCareer";
import { EmptyState } from "@/components/ui/empty-state";

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "Pass"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
      : status === "Disqualified" || status === "Reject"
        ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
        : status === "Waitlist"
          ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
          : "border-white/10 bg-white/[0.05] text-zinc-300";
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
      {status || "—"}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/40 px-3 py-2">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
        {label}
      </p>
      <p className="mt-0.5 truncate font-mono text-lg font-bold tabular-nums text-zinc-100" title={value}>
        {value}
      </p>
    </div>
  );
}

function attendanceTone(value: string): string {
  const v = value.trim().toLowerCase();
  if (v === "present" || v === "attended") return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
  if (v === "absent") return "border-rose-500/30 bg-rose-500/15 text-rose-300";
  if (v === "excused") return "border-amber-500/30 bg-amber-500/15 text-amber-300";
  return "border-white/10 bg-white/[0.04] text-zinc-500";
}

/**
 * Full 360° student profile: every application + every round enrollment,
 * fetched on open through the scope-enforcing server action. Contact
 * columns arrive only for roles allowed to see them.
 */
export function StudentProfileModal({
  phone,
  onClose,
}: {
  phone: string | null;
  onClose: () => void;
}) {
  const [career, setCareer] = useState<StudentCareer | null>(null);
  const [found, setFound] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBuildingPdf, setIsBuildingPdf] = useState(false);

  useEffect(() => {
    if (!phone) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fresh fetch per opened profile, mirrors InterviewTableRow prop sync
    setLoading(true);
    setError(null);
    setCareer(null);
    setFound(true);
    void (async () => {
      const res = await getStudentCareerAction(phone);
      if (cancelled) return;
      setLoading(false);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setCareer(res.career);
      setFound(res.found);
    })();
    return () => {
      cancelled = true;
    };
  }, [phone]);

  useEffect(() => {
    if (!phone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phone, onClose]);

  const downloadPdf = async () => {
    if (!career) return;
    setIsBuildingPdf(true);
    try {
      const { buildReportPdf } = await import("@/lib/dataManagerPdf");
      const rows: string[][] = [];
      for (const a of career.applications) {
        rows.push([
          `Application · ${a.timestamp || "undated"}`,
          a.course,
          a.interviewStatus || "—",
          [a.university, a.faculty].filter(Boolean).join(" · ") || "—",
        ]);
      }
      for (const e of career.enrollments) {
        rows.push([
          `Round · ${e.round}${e.finalized ? " (finalized)" : ""}`,
          e.course,
          e.status,
          `Present ${e.presentDays}/${e.totalDays} · Total ${e.total || "—"}`,
        ]);
      }
      const doc = buildReportPdf({
        title: `Student Career — ${career.displayName}`,
        subtitle: `${career.applications.length} applications · ${career.enrollments.length} rounds`,
        columns: ["Entry", "Course", "Status", "Details"],
        rows,
        summary: [
          { label: "Applications", value: String(career.summary.applicationCount) },
          { label: "Rounds", value: String(career.summary.roundCount) },
          { label: "Interview passes", value: String(career.summary.interviewPasses) },
          { label: "Course passes", value: String(career.summary.coursePasses) },
        ],
      });
      doc.save(`career-${career.displayName.replace(/\s+/g, "-")}.pdf`);
    } finally {
      setIsBuildingPdf(false);
    }
  };

  return (
    <AnimatePresence>
      {phone && (
        <motion.div
          key="student-profile"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Student profile`}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel hud-ring noise-overlay mesh-ghost flex max-h-[92dvh] w-full max-w-2xl animate-pop flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-black/40 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500/30 to-rose-900/30 text-sm font-bold text-rose-200">
                  {career ? career.displayName.trim().charAt(0).toUpperCase() || "?" : "…"}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-zinc-100">
                    {career?.displayName ?? "Loading…"}
                  </h3>
                  <p className="truncate font-mono text-[11px] text-zinc-500">
                    {career?.phone ? career.phone : "Student career"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {loading && (
                <div className="space-y-2" aria-label="Loading profile">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-[linear-gradient(100deg,#16161c_30%,#232329_50%,#16161c_70%)] bg-[length:200%_100%] animate-shimmer"
                    />
                  ))}
                </div>
              )}
              {error && (
                <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-300 animate-pop">
                  {error}
                </p>
              )}
              {!loading && !error && career && !found && (
                <EmptyState
                  icon={UserRound}
                  title="No records found for this number."
                  hint="The career joins registration rows and round enrollments by phone — nothing matched."
                />
              )}
              {!loading && !error && career && found && (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Stat label="Applications" value={String(career.summary.applicationCount)} />
                    <Stat label="Rounds" value={String(career.summary.roundCount)} />
                    <Stat label="Interview passes" value={String(career.summary.interviewPasses)} />
                    <Stat label="Course passes" value={String(career.summary.coursePasses)} />
                  </div>

                  <section className="space-y-2">
                    <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                      Applications · newest first
                    </h4>
                    {career.applications.map((a) => (
                      <div
                        key={a.rowNumber}
                        className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-semibold text-zinc-100">
                            {a.course}
                            <span className="ml-2 font-mono text-[11px] font-normal text-zinc-500">
                              {a.timestamp || "undated"} · row {a.rowNumber}
                            </span>
                          </p>
                          <StatusPill status={a.interviewStatus} />
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">
                          {[a.university, a.faculty].filter(Boolean).join(" · ") || "—"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                          {a.round && <span>Round: <span className="text-zinc-300">{a.round}</span></span>}
                          {a.finalStatus && <span>Final: <span className="text-zinc-300">{a.finalStatus}</span></span>}
                        </div>
                      </div>
                    ))}
                    {career.applications.length === 0 && (
                      <p className="text-xs text-zinc-600">No registration rows outside your scope.</p>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                      Round enrollments
                    </h4>
                    {career.enrollments.map((e) => (
                      <details
                        key={e.round}
                        className="group rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                      >
                        <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                          <p className="text-[13px] font-semibold text-zinc-100">
                            {e.round}
                            {e.finalized && (
                              <span className="ml-2 text-[10px] font-medium uppercase tracking-wider text-violet-300">
                                finalized
                              </span>
                            )}
                          </p>
                          <StatusPill status={e.status} />
                        </summary>
                        <div className="mt-2 space-y-2 border-t border-white/[0.06] pt-2">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <Stat label="Present" value={`${e.presentDays}/${e.totalDays}`} />
                            <Stat label="Project" value={e.projectGrade || "—"} />
                            <Stat label="Quiz" value={e.quizGrade || "—"} />
                            <Stat label="Total" value={e.total || "—"} />
                          </div>
                          {Object.keys(e.attendance).length > 0 && (
                            <div>
                              <p className="mb-1 text-[11px] font-medium text-zinc-500">Attendance</p>
                              <div className="flex flex-wrap gap-1">
                                {Object.entries(e.attendance).map(([day, value]) => (
                                  <span
                                    key={day}
                                    title={`${day}: ${value || "—"}`}
                                    className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium capitalize ${attendanceTone(value)}`}
                                  >
                                    {day.replace(/^day\s*/i, "D")}: {value.trim() === "" ? "–" : value}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {Object.keys(e.tasks).length > 0 && (
                            <div>
                              <p className="mb-1 text-[11px] font-medium text-zinc-500">Tasks</p>
                              <div className="flex flex-wrap gap-1">
                                {Object.entries(e.tasks).map(([task, value]) => {
                                  const missing = value.trim() === "" || value.trim() === "0";
                                  return (
                                    <span
                                      key={task}
                                      title={`${task}: ${value || "—"}`}
                                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium capitalize ${missing ? "border-rose-500/30 bg-rose-500/15 text-rose-300" : "border-white/10 bg-white/[0.04] text-zinc-300"}`}
                                    >
                                      {task.replace(/^task\s*/i, "T")}: {value.trim() === "" ? "–" : value}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                            {e.bonusPoints && <span>Bonus: <span className="text-zinc-300">{e.bonusPoints}</span></span>}
                            {e.finalStatus && <span>Final: <span className="text-zinc-300">{e.finalStatus}</span></span>}
                          </div>
                        </div>
                      </details>
                    ))}
                    {career.enrollments.length === 0 && (
                      <p className="text-xs text-zinc-600">Not enrolled in any round in scope.</p>
                    )}
                  </section>

                  <p className="text-[11px] leading-relaxed text-zinc-600">
                    Dates come from application timestamps; round tabs track Day N labels, not
                    calendar dates. Statuses are current snapshots — the sheet keeps no change history.
                  </p>
                </>
              )}
            </div>

            {career && found && !loading && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-white/[0.06] bg-black/40 p-4">
                <button
                  type="button"
                  onClick={downloadPdf}
                  disabled={isBuildingPdf}
                  className="btn-blood h-11 px-5 text-xs disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {isBuildingPdf ? "Building…" : "Download PDF"}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Clickable student name → opens their career profile. Owns its modal. */
export function StudentNameButton({
  name,
  phone,
  className,
  title,
}: {
  name: string;
  phone: string;
  className?: string;
  title?: string;
}) {
  const [openPhone, setOpenPhone] = useState<string | null>(null);
  const usablePhone = phone && phone !== "Unknown" ? phone : "";
  if (!usablePhone) {
    return <span className={className}>{name}</span>;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpenPhone(usablePhone)}
        title={title ?? `Open career profile for ${name}`}
        className={`inline-flex min-h-[44px] min-w-0 cursor-pointer items-center text-left underline-offset-4 transition-colors hover:text-white hover:underline ${className ?? ""}`}
      >
        <span className="block min-w-0 flex-1 truncate" title={name}>{name}</span>
      </button>
      <StudentProfileModal phone={openPhone} onClose={() => setOpenPhone(null)} />
    </>
  );
}
