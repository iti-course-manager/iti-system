"use client";

import { useEffect, useState } from "react";
import { studentLoginAction, studentLogoutAction, verifyStudentOtpAction } from "./actions";
import { dirForLocale, t, type PortalLocale } from "@/lib/studentPortalI18n";
import { buildSpreadsheetML, toExcelFilename } from "@/lib/excelExport";
import type { StudentPortalView } from "@/lib/studentPortalData";
import type { CareerApplication, CareerEnrollment } from "@/lib/studentCareer";

function downloadXls(filename: string, headers: string[], rows: unknown[][], sheetName: string) {
  const xml = buildSpreadsheetML(headers, rows, sheetName);
  const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = toExcelFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function ExcelButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
    >
      ⬇ {label}
    </button>
  );
}

function statusLabel(locale: PortalLocale, status: string): string {
  const map: Record<string, string> = {
    Pass: "pass",
    Approved: "pass",
    Disqualified: "disqualified",
    Active: "active",
    Fail: "fail",
    Reject: "fail",
    Rejected: "fail",
    Excused: "excused",
    Present: "present",
    "Not Present": "notPresent",
  };
  const key = map[status];
  return key ? t(locale, key) : status || t(locale, "notRecorded");
}

export function StudentPortalClient({
  session,
  view,
  loadError,
}: {
  session: { name: string } | null;
  view: StudentPortalView | null;
  loadError: boolean;
}) {
  const [locale, setLocale] = useState<PortalLocale>("en");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("iti:student-portal-locale");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate client-only locale preference after SSR
      if (saved === "ar" || saved === "en") setLocale(saved);
    } catch {
      // Ignore storage access errors.
    }
  }, []);
  const changeLocale = (next: PortalLocale) => {
    setLocale(next);
    try {
      window.localStorage.setItem("iti:student-portal-locale", next);
    } catch {
      // Ignore storage access errors.
    }
  };
  const dir = dirForLocale(locale);
  const [nationalId, setNationalId] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [otpRequired, setOtpRequired] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setError(null);
    try {
      await studentLogoutAction();
    } catch {
      setError(locale === "ar" ? "تعذر تسجيل الخروج. حاول مرة أخرى." : "Failed to log out. Please try again.");
      setLoggingOut(false);
    }
  };

  const L = (key: string) => t(locale, key);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await studentLoginAction({ nationalId, phone, consent, locale });
      if (!res.success) {
        setError(res.error || L("loginFailed"));
      } else if (res.otpRequired) {
        setOtpRequired(true);
      } else {
        // server refresh via full reload
        window.location.reload();
      }
    } catch {
      setError(L("loginFailed"));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await verifyStudentOtpAction({ nationalId, phone, code: otpCode, consent, locale });
      if (!res.success) setError(res.error || L("loginFailed"));
      else window.location.reload();
    } catch {
      setError(L("loginFailed"));
    } finally {
      setBusy(false);
    }
  };

  const apps = view?.career.applications ?? [];
  const enrollments = view?.career.enrollments ?? [];
  const appointments = view?.appointments ?? [];
  const summary = view?.career.summary;

  const appRows = (a: CareerApplication[]) => a.map((x) => [x.name, x.course, x.university, x.faculty, x.interviewStatus, x.round, x.finalStatus, x.timestamp]);
  const enrollRows = (e: CareerEnrollment[]) => e.map((x) => [x.round, x.course, x.status, `${x.presentDays}/${x.totalDays}`, x.projectGrade, x.quizGrade, x.bonusPoints, x.total, x.finalStatus, x.finalized ? "✓" : ""]);
  const apptRows = appointments.map((x) => [x.course, x.startDate, x.endDate, x.university, x.faculty, x.universityScope, x.facultyScope]);

  const overallStatus = apps.length === 0 && enrollments.length === 0
    ? L("notRecorded")
    : summary?.coursePasses ? L("pass") : summary?.courseFails ? L("fail") : L("active");

  return (
    <div dir={dir} lang={locale} className="relative min-h-screen overflow-hidden bg-[var(--bg)] p-4 text-[var(--text)] sm:p-8">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="bg-ambient-grid absolute inset-0 opacity-65" />
        <div className="absolute -top-24 left-1/4 h-[36rem] w-[36rem] rounded-full bg-[var(--theme-accent)]/[0.08] blur-[140px]" />
        <div className="absolute -bottom-24 right-1/5 h-[32rem] w-[32rem] rounded-full bg-[var(--telemetry)]/[0.06] blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-5xl space-y-5">
        <header className="glass-panel hud-brackets mesh-crimson flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              {locale === "ar" ? "بوابة متدربي معهد تكنولوجيا المعلومات" : "ITI STUDENT ACCESS // PORTAL"}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">{L("portalTitle")}</h1>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-[var(--muted)]" htmlFor="locale">{L("chooseLanguage")}</label>
            <select id="locale" value={locale} onChange={(e) => changeLocale(e.target.value as PortalLocale)} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--panel-solid)] px-2.5 py-1.5 text-sm text-[var(--text)]">
              <option value="en">{L("english")}</option>
              <option value="ar">{L("arabic")}</option>
            </select>
            {session && (
              <button type="button" disabled={loggingOut} onClick={handleLogout} className="btn-ghost px-3 py-1.5 text-xs disabled:opacity-50">{L("logout")}</button>
            )}
          </div>
        </header>

        {!session ? (
          <form onSubmit={login} className="glass-panel hud-brackets space-y-4 p-5 sm:p-6">
            <p className="text-sm text-[var(--muted)]">{L("verifyPrompt")}</p>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">{L("nationalId")}</span>
              <input dir="ltr" value={nationalId} onChange={(e) => setNationalId(e.target.value)} inputMode="numeric" className="field-dark" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">{L("phone")}</span>
              <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className="field-dark" />
            </label>
            {/* DATA USAGE CONSENT */}
            <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 py-1 text-xs text-[var(--text)]">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded accent-itiAccent" />
              <span className="leading-relaxed">
                {locale === "ar"
                  ? "أوافق على استخدام بياناتي الشخصية لغرض إدارة القبول والتدريب والتواصل، وأوافق على سياسة الخصوصية."
                  : "I consent to my data being used for admission, training, results, and communication purposes, per the privacy policy."}
              </span>
            </label>
            {error && <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
            <button type="submit" disabled={busy} className="btn-blood h-11 w-full px-4 text-sm">
              {L("login")}
            </button>
          </form>
        ) : null}
        {!session && otpRequired ? (
          <form onSubmit={verifyOtp} className="glass-panel hud-brackets space-y-4 p-5 sm:p-6">
            <p className="text-sm text-[var(--muted)]">
              {locale === "ar" ? "أرسلنا رمز تحقق من ٦ أرقام إلى بريدك الإلكتروني المسجل. أدخله للمتابعة (صالح لمدة ١٠ دقائق)." : "We emailed a 6-digit sign-in code to the address on your registration. Enter it to continue (valid 10 minutes)."}
            </p>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">{locale === "ar" ? "رمز التحقق" : "Verification code"}</span>
              <input dir="ltr" value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="field-dark" />
            </label>
            {error && <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
            <button type="submit" disabled={busy || otpCode.length !== 6} className="btn-blood h-11 w-full px-4 text-sm disabled:opacity-50">
              {locale === "ar" ? "تأكيد" : "Verify code"}
            </button>
          </form>
        ) : null}
        {session ? (
          <>
            <section className="glass-panel p-4">
              <p className="text-sm text-[var(--muted)]">
                {L("name")}: <span className="font-semibold text-[var(--text)]">{session.name}</span>
              </p>
              {!view?.found && <p className="mt-1 text-xs text-[var(--muted)]">{L("noData")}</p>}
              {loadError && (
                <p role="alert" className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">
                  {locale === "ar"
                    ? "تعذر تحميل بياناتك الآن. يرجى تحديث الصفحة والمحاولة لاحقاً."
                    : "Unable to load your records right now. Please refresh and try again shortly."}
                </p>
              )}
            </section>

            {/* STATUS */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text)]">{L("status")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("status", ["metric", "value"], [["status", overallStatus], ["applications", summary?.applicationCount ?? 0], ["rounds", summary?.roundCount ?? 0], ["interview_passes", summary?.interviewPasses ?? 0], ["course_passes", summary?.coursePasses ?? 0]], "Status")} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-subtle)] p-3"><p className="text-xs text-[var(--muted)]">{L("status")}</p><p className="text-sm font-medium text-[var(--text)]">{overallStatus}</p></div>
                <div className="rounded-xl border border-[var(--border-subtle)] p-3"><p className="text-xs text-[var(--muted)]">{L("applications")}</p><p className="text-sm font-medium text-[var(--text)]">{summary?.applicationCount ?? 0}</p></div>
                <div className="rounded-xl border border-[var(--border-subtle)] p-3"><p className="text-xs text-[var(--muted)]">{L("results")}</p><p dir="ltr" className="inline-block text-sm font-medium text-[var(--text)]">{summary?.coursePasses ?? 0} / {summary?.courseFails ?? 0}</p></div>
                <div className="rounded-xl border border-[var(--border-subtle)] p-3"><p className="text-xs text-[var(--muted)]">{L("interviewStatus")}</p><p className="text-sm font-medium text-[var(--text)]">{apps[0]?.interviewStatus ? statusLabel(locale, apps[0].interviewStatus) : L("notRecorded")}</p></div>
              </div>
            </section>

            {/* APPOINTMENT DATES */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text)]">{L("appointmentDates")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("appointment-dates", ["course", "start", "end", "university", "faculty", "university_scope", "faculty_scope"], apptRows, "Appointments")} />
              </div>
              {appointments.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{L("noData")}</p> : (
                <ul className="mt-3 space-y-2">
                  {appointments.map((a, i) => (
                    <li key={i} className="rounded-xl border border-[var(--border-subtle)] p-3 text-sm text-[var(--text)]">
                      <span className="font-semibold">{a.course}</span> — <span dir="ltr" className="font-mono">{a.startDate} → {a.endDate}</span>
                      {a.university ? ` · ${a.university}` : ""}{a.faculty ? ` · ${a.faculty}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* RESULTS + GRADES */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text)]">{L("results")} · {L("grades")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("results-and-grades", ["round", "course", "status", "attendance", "project", "quiz", "bonus", "total", "final", "finalized"], enrollRows(enrollments), "Results")} />
              </div>
              {enrollments.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{L("noData")}</p> : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="text-xs text-[var(--muted)]">
                      <tr><th className="p-2 text-start">{L("round")}</th><th className="p-2 text-start">{L("course")}</th><th className="p-2 text-start">{L("status")}</th><th className="p-2 text-start">{L("attendance")}</th><th className="p-2 text-start">{L("project")}</th><th className="p-2 text-start">{L("quiz")}</th><th className="p-2 text-start">{L("bonus")}</th><th className="p-2 text-start">{L("total")}</th><th className="p-2 text-start">{L("finalStatus")}</th></tr>
                    </thead>
                    <tbody>
                      {enrollments.map((e) => (
                        <tr key={e.round} className="border-t border-[var(--border-subtle)]">
                          <td className="p-2 text-[var(--text)]">{e.round}</td>
                          <td className="p-2">{e.course}</td>
                          <td className="p-2">{statusLabel(locale, e.status)}</td>
                          <td dir="ltr" className="p-2">{e.presentDays}/{e.totalDays}</td>
                          <td className="p-2">{e.projectGrade || L("notRecorded")}</td>
                          <td className="p-2">{e.quizGrade || L("notRecorded")}</td>
                          <td className="p-2">{e.bonusPoints || L("notRecorded")}</td>
                          <td className="p-2">{e.total || L("notRecorded")}</td>
                          <td className="p-2">{e.finalStatus ? statusLabel(locale, e.finalStatus) : L("notRecorded")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* APPLICATIONS */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text)]">{L("applications")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("applications", ["name", "course", "university", "faculty", "interview", "round", "final", "timestamp"], appRows(apps), "Applications")} />
              </div>
              {apps.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{L("noData")}</p> : (
                <ul className="mt-3 space-y-2">
                  {apps.map((a) => (
                    <li key={a.rowNumber} className="rounded-xl border border-[var(--border-subtle)] p-3 text-sm text-[var(--text)]">
                      <span className="font-semibold">{a.course}</span> · {a.university || L("notRecorded")} · {a.faculty || L("notRecorded")}
                      <span className="ms-2 text-xs text-[var(--muted)]">{a.interviewStatus ? statusLabel(locale, a.interviewStatus) : L("notRecorded")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
