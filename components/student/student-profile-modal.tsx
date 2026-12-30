"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  Download,
  ExternalLink,
  Plus,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import { getStudentCareerAction } from "@/app/(dashboard)/student/actions";
import {
  issueCertificateAction,
  revokeCertificateAction,
} from "@/app/(dashboard)/student/certificateActions";
import type { Certificate } from "@/lib/certificates";
import type { StudentCareer } from "@/lib/studentCareer";
import { EmptyState } from "@/components/ui/empty-state";
import { lockBodyScroll } from "@/lib/scrollLock";

const emptySubscribe = () => () => {};

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "Pass" || status === "Approved"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
      : status === "Disqualified" || status === "Reject" || status === "Rejected"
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
  if (v === "absent" || v === "not present") return "border-rose-500/30 bg-rose-500/15 text-rose-300";
  if (v === "excused") return "border-amber-500/30 bg-amber-500/15 text-amber-300";
  return "border-white/10 bg-white/[0.04] text-zinc-500";
}

function certificateTone(status: Certificate["status"]): string {
  return status === "issued"
    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
    : "border-zinc-500/30 bg-zinc-500/15 text-zinc-400";
}

/**
 * Full 360° student profile: every application + every round enrollment,
 * fetched on open through the scope-enforcing server action. The P3 identity
 * key is the National ID, with a phone fallback for legacy rows. Contact
 * columns arrive only for roles allowed to see them.
 */
export function StudentProfileModal({
  phone,
  nationalId,
  profileToken,
  onClose,
}: {
  phone: string | null;
  nationalId?: string | null;
  profileToken?: string | null;
  onClose: () => void;
}) {
  const [career, setCareer] = useState<StudentCareer | null>(null);
  const [resolvedToken, setResolvedToken] = useState<string | null>(null);
  const [found, setFound] = useState(true);
  const [canIssueCertificates, setCanIssueCertificates] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [certError, setCertError] = useState<string | null>(null);
  const [issuingRound, setIssuingRound] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isBuildingPdf, setIsBuildingPdf] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const open = Boolean(phone || nationalId || profileToken);
  const requestSeqRef = useRef(0);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      prevFocusRef.current?.focus?.();
      prevFocusRef.current = null;
    };
  }, [open]);

  const loadCareer = useCallback(async (): Promise<void> => {
    if (!phone && !nationalId && !profileToken) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    setCareer(null);
    setResolvedToken(null);
    setFound(true);
    try {
      const res = await getStudentCareerAction(
        phone ?? "",
        nationalId ?? undefined,
        profileToken ?? undefined,
      );
      if (seq !== requestSeqRef.current) return;
      if (!res.success) {
        setError(res.error);
        return;
      }
      setCareer(res.career);
      setResolvedToken(res.profileToken ?? null);
      setFound(res.found);
      setCanIssueCertificates(res.canIssueCertificates);
    } catch {
      if (seq !== requestSeqRef.current) return;
      setError("Failed to load student profile.");
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [phone, nationalId, profileToken]);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fresh fetch per opened profile, mirrors InterviewTableRow prop sync
    void loadCareer();
  }, [open, loadCareer]);

  const modalBusy = isBuildingPdf || issuingRound !== null || revokingId !== null;
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(modalBusy);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    busyRef.current = modalBusy;
  }, [modalBusy]);

  useEffect(() => {
    if (!open) return;
    const FOCUSABLE =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusTimer = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const first = panel.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? panel).focus();
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !panel.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    const releaseScroll = lockBodyScroll();
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", onKey);
      releaseScroll();
    };
  }, [open]);

  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const downloadCareerPdf = async () => {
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
      for (const c of career.certificates) {
        rows.push([
          `Certificate · ${c.issuedAt || "undated"}`,
          c.course,
          c.status,
          `${c.round || "—"} · ${c.certificateId}`,
        ]);
      }
      const doc = buildReportPdf({
        title: `Student Career — ${career.displayName}`,
        subtitle: `${career.applications.length} applications · ${career.enrollments.length} rounds · ${career.certificates.length} certificates`,
        columns: ["Entry", "Course", "Status", "Details"],
        rows,
        summary: [
          { label: "Applications", value: String(career.summary.applicationCount) },
          { label: "Rounds", value: String(career.summary.roundCount) },
          { label: "Course passes", value: String(career.summary.coursePasses) },
          { label: "Certificates", value: String(career.summary.certificateCount) },
        ],
      });
      doc.save(`career-${career.displayName.replace(/\s+/g, "-")}.pdf`);
    } catch {
      setError("Failed to generate the student career PDF.");
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const downloadCertificatePdf = async (certificate: Certificate) => {
    setDownloadingId(certificate.certificateId);
    setCertError(null);
    try {
      const { buildCertificatePdf } = await import("@/lib/certificatePdf");
      buildCertificatePdf(certificate).save(
        `certificate-${certificate.certificateId.replace(/[^\w-]+/g, "-")}.pdf`,
      );
    } catch {
      setCertError("Failed to build the certificate PDF.");
    } finally {
      setDownloadingId(null);
    }
  };

  const issueCertificate = async (round: string) => {
    if (!career?.nationalId) return;
    setIssuingRound(round);
    setCertError(null);
    try {
      const res = await issueCertificateAction({ nationalId: career.nationalId, round });
      if (!res.success) {
        setCertError(res.error);
        return;
      }
      await loadCareer();
    } catch {
      setCertError("Failed to issue certificate. Please try again.");
    } finally {
      setIssuingRound(null);
    }
  };

  const revokeCertificate = async (certificateId: string) => {
    setRevokingId(certificateId);
    setCertError(null);
    try {
      const res = await revokeCertificateAction(certificateId);
      if (!res.success) {
        setCertError(res.error);
        return;
      }
      await loadCareer();
    } catch {
      setCertError("Failed to revoke certificate. Please try again.");
    } finally {
      setRevokingId(null);
    }
  };

  const activeCertificateFor = (course: string, round: string): Certificate | undefined =>
    career?.certificates.find(
      (c) =>
        c.status === "issued" &&
        c.course.trim() === course.trim() &&
        c.round.trim() === round.trim(),
    );

  const eligibleEnrollments =
    career?.enrollments.filter(
      (e) =>
        e.finalized &&
        (e.finalStatus.trim() === "Pass" || e.status === "Pass") &&
        career.nationalId !== "" &&
        !activeCertificateFor(e.course, e.round),
    ) ?? [];

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="student-profile"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-4"
          onClick={() => {
            if (!modalBusy) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Student profile"
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel hud-ring noise-overlay mesh-ghost flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden focus:outline-none"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[var(--panel-2)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500/30 to-rose-900/30 text-sm font-bold text-rose-200">
                  {career ? career.displayName.trim().charAt(0).toUpperCase() || "?" : "…"}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-zinc-100">
                    {career?.displayName ?? "Loading…"}
                  </h3>
                  <p className="truncate font-mono text-[11px] text-zinc-500">
                    {career?.nationalId
                      ? `ID ${career.nationalId}`
                      : career?.phone
                        ? career.phone
                        : "Student career"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!modalBusy) onClose();
                }}
                disabled={modalBusy}
                aria-label="Close profile"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-[var(--text)] disabled:pointer-events-none disabled:opacity-40"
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
                      className="h-16 rounded-xl bg-[var(--panel-2)] animate-pulse"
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
                  title="No records found for this identity."
                  hint="The career joins registration rows and round enrollments by National ID, falling back to phone for legacy rows."
                />
              )}
              {!loading && !error && career && found && (
                <>
                  {(career.identityIncomplete || career.conflicts.length > 0) && (
                    <div className="space-y-2">
                      {career.identityIncomplete && (
                        <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          No National ID is on file for this student yet; the profile was resolved
                          by phone. Add the ID to a row to lock the identity.
                        </p>
                      )}
                      {career.conflicts.map((conflict, i) => (
                        <p
                          key={`${conflict.kind}-${i}`}
                          className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          {conflict.message}
                        </p>
                      ))}
                    </div>
                  )}

                  {career.nationalId && career.personal && (
                    <section className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                        Identity
                      </h4>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Stat label="National ID" value={career.nationalId} />
                        <Stat label="Birthdate" value={career.personal.birthdate || "—"} />
                        <Stat label="Gender" value={career.personal.gender || "—"} />
                        <Stat label="Governorate" value={career.personal.governorate || "—"} />
                      </div>
                    </section>
                  )}

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <Stat label="Applications" value={String(career.summary.applicationCount)} />
                    <Stat label="Rounds" value={String(career.summary.roundCount)} />
                    <Stat label="Interview passes" value={String(career.summary.interviewPasses)} />
                    <Stat label="Course passes" value={String(career.summary.coursePasses)} />
                    <Stat label="Certificates" value={String(career.summary.certificateCount)} />
                  </div>

                  <section className="space-y-2">
                    <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                      Certificates
                    </h4>
                    {certError && (
                      <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300">
                        {certError}
                      </p>
                    )}
                    {career.certificates.map((certificate) => (
                      <div
                        key={certificate.certificateId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-zinc-100">
                            <Award className="mr-1.5 inline h-4 w-4 text-rose-300" />
                            {certificate.course}
                            <span className="ml-2 font-mono text-[11px] font-normal text-zinc-500">
                              {certificate.round || "—"}
                            </span>
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-zinc-500">
                            {certificate.certificateId} · {certificate.issuedAt || "undated"}
                            {certificate.total ? ` · Total ${certificate.total}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${certificateTone(certificate.status)}`}
                          >
                            {certificate.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => void downloadCertificatePdf(certificate)}
                            disabled={downloadingId === certificate.certificateId}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-white/[0.08] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {downloadingId === certificate.certificateId ? "Building…" : "PDF"}
                          </button>
                          {canIssueCertificates && certificate.status === "issued" && (
                            <button
                              type="button"
                              onClick={() => void revokeCertificate(certificate.certificateId)}
                              disabled={revokingId === certificate.certificateId}
                              className="inline-flex h-9 items-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              {revokingId === certificate.certificateId ? "Revoking…" : "Revoke"}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {career.certificates.length === 0 && (
                      <p className="text-xs text-zinc-600">No certificates issued yet.</p>
                    )}

                    {canIssueCertificates && eligibleEnrollments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {eligibleEnrollments.map((e) => (
                          <button
                            key={e.round}
                            type="button"
                            onClick={() => void issueCertificate(e.round)}
                            disabled={issuingRound === e.round}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {issuingRound === e.round ? "Issuing…" : `Issue · ${e.round}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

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
                                  const trimmed = value.trim();
                                  const missing = trimmed === "" || trimmed === "0" || trimmed.toLowerCase() === "unclaimed";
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-[var(--panel-2)] p-4">
                {(career.nationalId || career.phone || resolvedToken || profileToken || nationalId) && (
                  <Link
                    href={`/students/${encodeURIComponent(career.nationalId || career.phone || resolvedToken || profileToken || nationalId || "")}`}
                    onClick={onClose}
                    className="btn-ghost h-11 px-4 text-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Full Profile
                  </Link>
                )}
                <button
                  type="button"
                  onClick={downloadCareerPdf}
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
    </AnimatePresence>,
    document.body,
  );
}

/** Clickable student name → opens their career profile. Owns its modal. */
export function StudentNameButton({
  name,
  phone,
  nationalId,
  profileToken,
  className,
  title,
}: {
  name: string;
  phone: string;
  nationalId?: string;
  profileToken?: string;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState<{ phone: string; nationalId: string; profileToken: string } | null>(null);
  const handleClose = useCallback(() => setOpen(null), []);
  const usablePhone = phone && phone !== "Unknown" ? phone : "";
  const usableId = nationalId && nationalId !== "Unknown" ? nationalId : "";
  const usableToken = profileToken?.trim() || "";
  if (!usablePhone && !usableId && !usableToken) {
    return (
      <span className={`block min-w-0 truncate ${className ?? ""}`} title={name}>
        {name}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen({ phone: usablePhone, nationalId: usableId, profileToken: usableToken })}
        title={title ?? `Open career profile for ${name}`}
        className={`inline-flex min-h-[44px] min-w-0 cursor-pointer items-center text-left underline-offset-4 transition-colors hover:text-[var(--text)] hover:underline ${className ?? ""}`}
      >
        <span className="block min-w-0 flex-1 truncate" title={name}>{name}</span>
      </button>
      {open && (
        <StudentProfileModal
          phone={open.phone || null}
          nationalId={open.nationalId || null}
          profileToken={open.profileToken || null}
          onClose={handleClose}
        />
      )}
    </>
  );
}
