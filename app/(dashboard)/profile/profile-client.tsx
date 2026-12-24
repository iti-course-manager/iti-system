"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { changeOwnPasswordAction, updateOwnProfileAction } from "./actions";
import { avatarUrlFor, displayNameOf, isTestAccount } from "@/lib/userProfile";
import { UserAvatar } from "@/components/ui/user-avatar";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import { formatBirthdate, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import type { InterviewAssignment } from "@/lib/interviewAssignments";
import type { StudentCareer } from "@/lib/studentCareer";
import { formatExamStatusLabel, type StudentExamSummary } from "@/lib/userStudentMatch";

type ProfileData = {
  email: string;
  role: string;
  name: string;
  phone: string;
  nationalId: string;
  avatar: string;
  assignedRounds: string[];
  myAssignments: InterviewAssignment[];
  studentCareer?: StudentCareer | null;
  studentExams?: StudentExamSummary[];
};

export function ProfileClient({ initial }: { initial: ProfileData }) {
  const router = useRouter();
  const { update: refreshSession } = useSession();

  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [nationalId, setNationalId] = useState(initial.nationalId);
  const [isSaving, setIsSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPw, setIsChangingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const [photoUrl, setPhotoUrl] = useState<string | null>(avatarUrlFor(initial.avatar));
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const handlePhotoFile = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingPhoto(true);
    setPhotoMsg(null);
    try {
      const form = new FormData();
      form.append("photo", file);
      const res = await fetch("/api/avatar", { method: "POST", body: form });
      const data = await res.json();
      if (data.success) {
        setPhotoUrl(data.url);
        await refreshSession();
        router.refresh();
      } else {
        setPhotoMsg({ text: data.error || "Failed to upload photo.", type: "error" });
      }
    } catch {
      setPhotoMsg({ text: "Failed to upload photo.", type: "error" });
    }
    setIsUploadingPhoto(false);
  };

  const handleRemovePhoto = async () => {
    setIsUploadingPhoto(true);
    setPhotoMsg(null);
    try {
      const form = new FormData();
      form.append("action", "remove");
      const res = await fetch("/api/avatar", { method: "POST", body: form });
      const data = await res.json();
      if (data.success) {
        setPhotoUrl(null);
        await refreshSession();
        router.refresh();
      } else {
        setPhotoMsg({ text: data.error || "Failed to remove photo.", type: "error" });
      }
    } catch {
      setPhotoMsg({ text: "Failed to remove photo.", type: "error" });
    }
    setIsUploadingPhoto(false);
  };

  const exempt = isTestAccount(initial.email);
  const phoneCheck = validateEgyptianMobile(phone);
  const idCheck = validateEgyptianNationalId(nationalId);
  const profileValid = exempt || (name.trim() !== "" && phoneCheck.valid && idCheck.valid);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setProfileMsg(null);

    try {
      const result = await updateOwnProfileAction({ name, phone, nationalId });
      if (result.success) {
        setProfileMsg({ text: "Profile updated.", type: "success" });
        await refreshSession();
        router.refresh();
      } else {
        setProfileMsg({ text: result.error || "Failed to update profile.", type: "error" });
      }
    } catch {
      setProfileMsg({ text: "Network error while updating profile.", type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPw) return;
    if (newPassword !== confirmPassword) {
      setPwMsg({ text: "New passwords do not match.", type: "error" });
      return;
    }
    setIsChangingPw(true);
    setPwMsg(null);

    try {
      const result = await changeOwnPasswordAction({ currentPassword, newPassword });
      if (result.success) {
        setPwMsg({ text: "Password changed.", type: "success" });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setPwMsg({ text: result.error || "Failed to change password.", type: "error" });
      }
    } catch {
      setPwMsg({ text: "Network error while changing password.", type: "error" });
    } finally {
      setIsChangingPw(false);
    }
  };

  const msgBox = (msg: { text: string; type: "success" | "error" } | null) =>
    msg && (
      <div className={`rounded-xl border p-3 text-sm font-medium animate-pop ${msg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
        {msg.text}
      </div>
    );

  const studentCareer = initial.studentCareer ?? null;
  const studentExams = initial.studentExams ?? [];

  const buildOwnerReport = (): EntityReportSpec => {
    const tables: EntityReportSpec["tables"] = [
      {
        title: `Assigned Classroom Rounds (${initial.assignedRounds.length})`,
        headers: ["Round Name"],
        rows: initial.assignedRounds.map((r) => [r]),
      },
      {
        title: `Interview Assignments (${initial.myAssignments.length})`,
        headers: ["Course", "University", "Faculty", "Start Date", "End Date"],
        rows: initial.myAssignments.map((a) => [
          a.course || "All",
          a.university || "All",
          a.faculty || "All",
          a.startDate || "—",
          a.endDate || "—",
        ]),
      },
    ];

    if (studentCareer) {
      tables.push(
        {
          title: `My Student Classroom Rounds (${studentCareer.enrollments.length})`,
          headers: ["Round", "Course", "Attend", "Project", "Quiz", "Bonus", "Total", "Status"],
          rows: studentCareer.enrollments.map((e) => [
            e.round,
            e.course || "—",
            `${e.presentDays}/${e.totalDays}`,
            e.projectGrade || "—",
            e.quizGrade || "—",
            e.bonusPoints || "0",
            e.total || "—",
            e.finalStatus || e.status || "—",
          ]),
        },
        {
          title: `My Student Applications (${studentCareer.applications.length})`,
          headers: ["Date", "Course", "Interview", "Round", "Final Status"],
          rows: studentCareer.applications.map((a) => [
            a.timestamp || "—",
            a.course || "—",
            a.interviewStatus || "Pending",
            a.round || "—",
            a.finalStatus || "—",
          ]),
        },
        {
          title: `My Exam Attempts (${studentExams.length})`,
          headers: ["Course", "Score", "Pass Mark", "Result", "Submitted"],
          rows: studentExams.map((ex) => [
            ex.course,
            `${ex.score}/${ex.maxScore}`,
            String(ex.passMark),
            formatExamStatusLabel(ex),
            ex.submittedAt || "—",
          ]),
        },
        {
          title: `My Certificates (${studentCareer.certificates.length})`,
          headers: ["Certificate ID", "Course", "Round", "Status"],
          rows: studentCareer.certificates.map((c) => [
            c.certificateId,
            c.course,
            c.round,
            c.status,
          ]),
        },
      );
    }

    return {
      filename: `profile-${displayNameOf({ name, email: initial.email })}`,
      category: studentCareer
        ? "Dual-Identity Profile Report (Staff + Student)"
        : "Staff / Ambassador Profile Report",
      title: displayNameOf({ name, email: initial.email }),
      subtitle: `${initial.role.replace("_", " ").toUpperCase()} · ${initial.email}${studentCareer ? " · Also ITI Student" : ""}`,
      generatedBy: displayNameOf({ name, email: initial.email }),
      metadata: [
        { label: "Email", value: initial.email },
        { label: "Role", value: initial.role.replace("_", " ") },
        { label: "Phone", value: phone || "—" },
        { label: "National ID", value: nationalId || "—" },
      ],
      kpis: [
        { label: "Assigned Rounds", value: String(initial.assignedRounds.length) },
        { label: "Interview Scopes", value: String(initial.myAssignments.length) },
        ...(studentCareer
          ? [
              { label: "Student Rounds", value: String(studentCareer.summary.roundCount) },
              { label: "Certificates", value: String(studentCareer.summary.certificateCount) },
            ]
          : []),
      ],
      tables,
    };
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
      {/* Identity card */}
      <div className="glass-panel hud-ring noise-overlay mesh-crimson animate-rise p-6 lg:col-span-2">
        <div className="relative z-[2] flex flex-col items-center py-4 text-center">
          <UserAvatar
            src={photoUrl}
            name={name || initial.email}
            email={initial.email}
            size="lg"
            className="shadow-[0_0_32px_-6px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)]"
          />
          <h2 className="mt-4 text-xl font-bold tracking-tight text-zinc-50">
            {displayNameOf({ name, email: initial.email })}
          </h2>
          <p className="mt-1 text-[13px] text-zinc-500">{initial.email}</p>
          <span className="mt-3 inline-flex rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold capitalize text-violet-300">
            {initial.role.replace("_", " ")}
          </span>
          {studentCareer && (
            <span className="mt-2 inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              Dual Identity · Staff + Student
            </span>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <label className="btn-ghost-dark h-9 cursor-pointer px-4 text-[13px] focus-within:ring-2 focus-within:ring-[var(--theme-accent)] focus-within:ring-offset-2">
              {isUploadingPhoto ? "Uploading..." : "Upload Photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={isUploadingPhoto}
                onChange={(e) => {
                  handlePhotoFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <EntityReportMenu label="Profile Report" buildSpec={buildOwnerReport} />
          </div>
          <button
            type="button"
            onClick={handleRemovePhoto}
            disabled={isUploadingPhoto || !photoUrl}
            title={photoUrl ? "Delete the photo permanently" : "No photo uploaded yet"}
            className="mt-2 inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-zinc-500 transition-colors hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-zinc-500"
          >
            Reset photo
          </button>
          {photoMsg && (
            <p className={`mt-2 text-xs ${photoMsg.type === "success" ? "text-emerald-400" : "text-rose-300"}`}>
              {photoMsg.text}
            </p>
          )}
          <p className="mt-1 text-[11px] text-zinc-600">JPEG, PNG, or WebP · max 2MB</p>
        </div>
      </div>

      {/* Edit profile */}
      <form onSubmit={handleSaveProfile} className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-6 lg:col-span-4" style={{ animationDelay: "60ms" }}>
        <h3 className="relative z-[2] text-base font-bold tracking-tight text-zinc-100">Edit Profile</h3>
        {msgBox(profileMsg)}
        <div className="relative z-[2]">
          <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
            Display Name {!exempt && <span className="text-rose-400">*</span>}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required={!exempt}
            className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
            placeholder="e.g. Ahmed Eladham"
          />
        </div>
        <div className="relative z-[2] grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
              Phone {!exempt && <span className="text-rose-400">*</span>}
            </label>
            <input
              type="text"
              inputMode="tel"
              required={!exempt}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
              placeholder="01xxxxxxxxx"
            />
            {phone.trim() !== "" && !phoneCheck.valid && (
              <span className="mt-1 block text-xs text-amber-400">{phoneCheck.error}</span>
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
              National ID {!exempt && <span className="text-rose-400">*</span>}
            </label>
            <input
              type="text"
              inputMode="numeric"
              required={!exempt}
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
              placeholder="14 digits"
            />
            {nationalId.trim() !== "" && !idCheck.valid && (
              <span className="mt-1 block text-xs text-amber-400">{idCheck.error}</span>
            )}
            {idCheck.valid && idCheck.info && (
              <span className="mt-1 block text-xs text-emerald-400">
                {idCheck.info.governorate} · {idCheck.info.gender} · born {formatBirthdate(idCheck.info.birthdate)}
              </span>
            )}
          </div>
        </div>
        <div className="relative z-[2] flex items-center justify-between gap-3">
          <p className="text-xs text-zinc-600">Email and role are managed by an admin.</p>
          <button type="submit" disabled={isSaving || !profileValid} className="btn-blood h-10 px-5">
            {isSaving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      {/* Responsibilities */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise p-6 lg:col-span-3" style={{ animationDelay: "120ms" }}>
        <h3 className="relative z-[2] text-base font-bold tracking-tight text-zinc-100">My Responsibilities</h3>
        <div className="relative z-[2] mt-4 space-y-4">
          <div>
            <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Classroom rounds
            </p>
            {initial.assignedRounds.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {initial.assignedRounds.map((r) => (
                  <span key={r} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[13px] text-zinc-200">
                    {r}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-zinc-600">No classroom rounds assigned.</p>
            )}
          </div>
          <div>
            <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Interview assignments
            </p>
            {initial.myAssignments.length > 0 ? (
              <div className="space-y-2">
                {initial.myAssignments.map((a) => (
                  <div key={a.id} className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
                    <p className="text-sm font-semibold text-zinc-100">{a.course}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {a.startDate} – {a.endDate}
                      {a.university ? ` · ${a.university}` : ""}
                      {a.faculty ? ` · ${a.faculty}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-zinc-600">No interview assignments.</p>
            )}
          </div>
        </div>
      </div>

      {/* Change password */}
      <form onSubmit={handleChangePassword} className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-6 lg:col-span-3" style={{ animationDelay: "180ms" }}>        <h3 className="relative z-[2] text-base font-bold tracking-tight text-zinc-100">Change Password</h3>
        {msgBox(pwMsg)}
        <div className="relative z-[2]">
          <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">Current Password</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="field-dark focus:field-dark-focus py-2.5"
            autoComplete="current-password"
          />
        </div>
        <div className="relative z-[2] grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="field-dark focus:field-dark-focus py-2.5"
              autoComplete="new-password"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">Confirm New Password</label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="field-dark focus:field-dark-focus py-2.5"
              autoComplete="new-password"
            />
          </div>
        </div>
        <div className="relative z-[2] flex justify-end">
          <button type="submit" disabled={isChangingPw} className="btn-blood h-10 px-5">
            {isChangingPw ? "Changing..." : "Change Password"}
          </button>
        </div>
      </form>

      {/* Dual-identity student career */}
      {studentCareer && (
        <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-5 p-6 lg:col-span-6" style={{ animationDelay: "220ms" }}>
          <div className="relative z-[2] flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300">
                DUAL IDENTITY // MY STUDENT CAREER
              </p>
              <h3 className="mt-1 text-base font-bold tracking-tight text-[var(--text)]">
                ITI Student Record ({studentCareer.summary.roundCount} rounds · {studentCareer.summary.applicationCount} applications)
              </h3>
            </div>
            <span className="text-xs text-[var(--muted)]">
              Certificates: <strong className="text-[var(--text)]">{studentCareer.summary.certificateCount}</strong>
            </span>
          </div>

          {studentCareer.enrollments.length > 0 && (
            <div className="relative z-[2] overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="table-shell text-left">
                <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2">Round</th>
                    <th className="px-3 py-2">Course</th>
                    <th className="px-3 py-2 text-right">Attend</th>
                    <th className="px-3 py-2 text-right">Project</th>
                    <th className="px-3 py-2 text-right">Quiz</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {studentCareer.enrollments.map((enr) => (
                    <tr key={enr.round}>
                      <td className="px-3 py-2 font-semibold text-[var(--text)]">{enr.round}</td>
                      <td className="px-3 py-2 text-[var(--muted)]">{enr.course || "—"}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text)]">{enr.presentDays}/{enr.totalDays}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text)]">{enr.projectGrade || "—"}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text)]">{enr.quizGrade || "—"}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[var(--theme-accent)]">{enr.total || "—"}</td>
                      <td className="px-3 py-2 text-[var(--text)]">{enr.finalStatus || enr.status || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {studentCareer.applications.length > 0 && (
            <div className="relative z-[2] overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="table-shell text-left">
                <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Course</th>
                    <th className="px-3 py-2">Interview</th>
                    <th className="px-3 py-2">Round</th>
                    <th className="px-3 py-2">Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {studentCareer.applications.map((a, idx) => (
                    <tr key={`${a.course}-${a.timestamp}-${idx}`}>
                      <td className="px-3 py-2 font-mono text-[var(--muted)]">{a.timestamp || "—"}</td>
                      <td className="px-3 py-2 font-semibold text-[var(--text)]">{a.course || "—"}</td>
                      <td className="px-3 py-2 text-[var(--text)]">{a.interviewStatus || "Pending"}</td>
                      <td className="px-3 py-2 text-[var(--muted)]">{a.round || "—"}</td>
                      <td className="px-3 py-2 text-[var(--text)]">{a.finalStatus || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {studentExams.length > 0 && (
            <div className="relative z-[2] overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="table-shell text-left">
                <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2">Exam Course</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-3 py-2 text-right">Pass Mark</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {studentExams.map((ex) => (
                    <tr key={ex.attemptId}>
                      <td className="px-3 py-2 font-semibold text-[var(--text)]">{ex.course}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text)]">{ex.score}/{ex.maxScore}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--muted)]">{ex.passMark}</td>
                      <td className="px-3 py-2 text-[var(--text)]">
                        {formatExamStatusLabel(ex)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
