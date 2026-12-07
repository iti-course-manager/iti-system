"use client";

import { useState } from "react";
import { studentLoginAction, studentLogoutAction } from "./actions";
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
    <button onClick={onClick} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20">
      ⬇ {label}
    </button>
  );
}

function statusLabel(locale: PortalLocale, status: string): string {
  const map: Record<string, string> = { Pass: "pass", Disqualified: "disqualified", Active: "active", Fail: "fail", Excused: "excused", Present: "present", "Not Present": "notPresent" };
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
  const dir = dirForLocale(locale);
  const [nationalId, setNationalId] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const L = (key: string) => t(locale, key);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await studentLoginAction({ nationalId, phone, consent });
    if (!res.success) setError(res.error === "You must consent to data usage to continue." ? L("loginFailed") : res.error || L("loginFailed"));
    // server refresh via full reload
    if (res.success) window.location.reload();
    setBusy(false);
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
    <div dir={dir} lang={locale} className="min-h-screen bg-zinc-950 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-white">{L("portalTitle")}</h1>
          <div className="flex items-center gap-2">
            <label className="text-xs text-zinc-400" htmlFor="locale">{L("chooseLanguage")}</label>
            <select id="locale" value={locale} onChange={(e) => setLocale(e.target.value as PortalLocale)} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-zinc-100">
              <option value="en">{L("english")}</option>
              <option value="ar">{L("arabic")}</option>
            </select>
            {session && (
              <button onClick={() => studentLogoutAction()} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5">{L("logout")}</button>
            )}
          </div>
        </header>

        {!session ? (
          <form onSubmit={login} className="glass-panel space-y-4 p-5 sm:p-6">
            <p className="text-sm text-zinc-400">{L("verifyPrompt")}</p>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-400">{L("nationalId")}</span>
              <input value={nationalId} onChange={(e) => setNationalId(e.target.value)} inputMode="numeric" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-itiAccent" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-400">{L("phone")}</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-itiAccent" />
            </label>
            {/* DATA USAGE CONSENT */}
            <label className="flex items-start gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 min-h-[44px] min-w-[44px]" />
              <span>
                {locale === "ar"
                  ? "أوافق على استخدام بياناتي الشخصية لغرض إدارة القبول والتدريب والتواصل، وأوافق على سياسة الخصوصية."
                  : "I consent to my data being used for admission, training, results, and communication purposes, per the privacy policy."}
              </span>
            </label>
            {error && <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-xl border border-itiAccent/40 bg-itiAccent/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-itiAccent/25 disabled:opacity-50">
              {L("login")}
            </button>
          </form>
        ) : (
          <>
            <section className="glass-panel p-4">
              <p className="text-sm text-zinc-300">
                {L("name")}: <span className="font-medium text-white">{session.name}</span>
              </p>
              <p className="mt-1 text-xs text-zinc-500">{view?.found ? "" : L("noData")}</p>
              {loadError && <p className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">{L("loginFailed")}</p>}
            </section>

            {/* STATUS */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-100">{L("status")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("status", ["metric", "value"], [["status", overallStatus], ["applications", summary?.applicationCount ?? 0], ["rounds", summary?.roundCount ?? 0], ["interview_passes", summary?.interviewPasses ?? 0], ["course_passes", summary?.coursePasses ?? 0]], "Status")} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.07] p-3"><p className="text-xs text-zinc-500">{L("status")}</p><p className="text-sm text-zinc-100">{overallStatus}</p></div>
                <div className="rounded-xl border border-white/[0.07] p-3"><p className="text-xs text-zinc-500">{L("applications")}</p><p className="text-sm text-zinc-100">{summary?.applicationCount ?? 0}</p></div>
                <div className="rounded-xl border border-white/[0.07] p-3"><p className="text-xs text-zinc-500">{L("results")}</p><p className="text-sm text-zinc-100">{summary?.coursePasses ?? 0} / {summary?.courseFails ?? 0}</p></div>
                <div className="rounded-xl border border-white/[0.07] p-3"><p className="text-xs text-zinc-500">{L("interviewStatus")}</p><p className="text-sm text-zinc-100">{apps[0]?.interviewStatus || L("notRecorded")}</p></div>
              </div>
            </section>

            {/* APPOINTMENT DATES */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-100">{L("appointmentDates")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("appointment-dates", ["course", "start", "end", "university", "faculty", "university_scope", "faculty_scope"], apptRows, "Appointments")} />
              </div>
              {appointments.length === 0 ? <p className="mt-3 text-sm text-zinc-500">{L("noData")}</p> : (
                <ul className="mt-3 space-y-2">
                  {appointments.map((a, i) => (
                    <li key={i} className="rounded-xl border border-white/[0.07] p-3 text-sm text-zinc-300">
                      <span className="font-medium text-zinc-100">{a.course}</span> — {a.startDate} → {a.endDate}
                      {a.university ? ` · ${a.university}` : ""}{a.faculty ? ` · ${a.faculty}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* RESULTS + GRADES */}
            <section className="glass-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-100">{L("results")} &amp; {L("grades")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("results-and-grades", ["round", "course", "status", "attendance", "project", "quiz", "bonus", "total", "final", "finalized"], enrollRows(enrollments), "Results")} />
              </div>
              {enrollments.length === 0 ? <p className="mt-3 text-sm text-zinc-500">{L("noData")}</p> : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-zinc-500">
                      <tr><th className="p-2">{L("round")}</th><th className="p-2">{L("course")}</th><th className="p-2">{L("status")}</th><th className="p-2">{L("attendance")}</th><th className="p-2">{L("project")}</th><th className="p-2">{L("quiz")}</th><th className="p-2">{L("bonus")}</th><th className="p-2">{L("total")}</th><th className="p-2">{L("finalStatus")}</th></tr>
                    </thead>
                    <tbody>
                      {enrollments.map((e) => (
                        <tr key={e.round} className="border-t border-white/[0.05]">
                          <td className="p-2 text-zinc-200">{e.round}</td>
                          <td className="p-2">{e.course}</td>
                          <td className="p-2">{statusLabel(locale, e.status)}</td>
                          <td className="p-2">{e.presentDays}/{e.totalDays}</td>
                          <td className="p-2">{e.projectGrade || L("notRecorded")}</td>
                          <td className="p-2">{e.quizGrade || L("notRecorded")}</td>
                          <td className="p-2">{e.bonusPoints || L("notRecorded")}</td>
                          <td className="p-2">{e.total || L("notRecorded")}</td>
                          <td className="p-2">{e.finalStatus || L("notRecorded")}</td>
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
                <h2 className="text-sm font-semibold text-zinc-100">{L("applications")}</h2>
                <ExcelButton label="Excel" onClick={() => downloadXls("applications", ["name", "course", "university", "faculty", "interview", "round", "final", "timestamp"], appRows(apps), "Applications")} />
              </div>
              {apps.length === 0 ? <p className="mt-3 text-sm text-zinc-500">{L("noData")}</p> : (
                <ul className="mt-3 space-y-2">
                  {apps.map((a) => (
                    <li key={a.rowNumber} className="rounded-xl border border-white/[0.07] p-3 text-sm text-zinc-300">
                      <span className="font-medium text-zinc-100">{a.course}</span> · {a.university || L("notRecorded")} · {a.faculty || L("notRecorded")}
                      <span className="ms-2 text-xs text-zinc-500">{a.interviewStatus || L("notRecorded")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
