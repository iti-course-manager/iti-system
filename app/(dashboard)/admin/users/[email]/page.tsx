import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, UserX } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getSystemUsers } from "@/lib/users";
import { avatarUrlFor, displayNameOf, isTestAccount, toSafeUser } from "@/lib/userProfile";
import { homePathForRole } from "@/lib/auth";
import { displayNationalId } from "@/lib/nationalIdSecurity";
import { formatBirthdate, validateEgyptianNationalId } from "@/lib/validators";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import {
  getAssignmentsForInstructor,
  getInterviewAssignments,
} from "@/lib/interviewAssignments";
import { loadStaffActivity, loadStudentExamsForKeys } from "@/lib/unifiedProfile";
import { getStudentCareerAction } from "@/app/(dashboard)/student/actions";
import {
  normalizeCareerNationalId,
  normalizeCareerPhone,
  type StudentCareer,
} from "@/lib/studentCareer";
import type {
  StaffAssignmentSummary,
  StaffRoundSummary,
  StudentExamSummary,
} from "@/lib/userStudentMatch";
import { UserProfileClient } from "./user-profile-client";

export const metadata = {
  title: "User Profile | ITI Course Manager",
};

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ email: string }>;
}) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") {
    redirect(homePathForRole(session.user.role));
  }

  const { email: rawParam } = await params;
  let decodedEmail = rawParam;
  try {
    decodedEmail = decodeURIComponent(rawParam);
  } catch {
    decodedEmail = rawParam;
  }
  const targetEmail = decodedEmail.toLowerCase().trim();

  const users = await getSystemUsers();
  const targetUser = users.find((u) => u.email.toLowerCase().trim() === targetEmail) ?? null;

  if (!targetUser) {
    return (
      <DashboardShell
        role={session.user.role}
        name={session.user.name}
        title="User Not Found"
      >
        <div className="space-y-4">
          <Link href="/admin/users" className="btn-ghost h-9 w-fit px-3 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to User Management
          </Link>
          <div className="glass-panel hud-ring mesh-ghost p-8 text-center">
            <UserX className="mx-auto h-10 w-10 text-rose-400" />
            <h2 className="mt-3 text-lg font-bold text-[var(--text)]">User Not Found</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              No account matches <span className="font-mono">{decodedEmail || "—"}</span> in SystemUsers.
            </p>
          </div>
        </div>
      </DashboardShell>
    );
  }

  const safeUser = toSafeUser(targetUser);
  const fullName = displayNameOf(targetUser);
  const nationalId = displayNationalId(targetUser.nationalId, session.user.role);
  const idInfo = nationalId ? validateEgyptianNationalId(nationalId) : { valid: false };
  const personal =
    idInfo.valid && idInfo.info
      ? {
          birthdate: formatBirthdate(idInfo.info.birthdate),
          gender: idInfo.info.gender,
          governorate: idInfo.info.governorate,
        }
      : null;

  const [finalizedRounds, allAssignments, activity, careerResult] = await Promise.all([
    getFinalizedRounds().catch(() => []),
    getInterviewAssignments().catch(() => []),
    loadStaffActivity(targetUser.email, 50),
    !isTestAccount(targetUser.email) && (targetUser.nationalId || targetUser.phone)
      ? getStudentCareerAction(
          targetUser.phone || "",
          targetUser.nationalId || undefined,
        ).catch(() => ({ success: false as const, error: "Lookup unavailable" }))
      : Promise.resolve(null),
  ]);

  const finalizedSet = new Set(finalizedRounds.map((f) => f.round));
  const assignedRounds: StaffRoundSummary[] = (safeUser.assignedRounds ?? [])
    .map((r) => r.trim())
    .filter(Boolean)
    .map((round) => ({
      round,
      finalized: finalizedSet.has(round),
    }));

  const assignments: StaffAssignmentSummary[] = getAssignmentsForInstructor(
    allAssignments,
    targetUser.email,
  ).map((a) => ({
    id: a.id,
    course: a.course,
    startDate: a.startDate,
    endDate: a.endDate,
    university: a.university,
    faculty: a.faculty,
  }));

  const rawCareer: StudentCareer | null =
    careerResult && careerResult.success && careerResult.found ? careerResult.career : null;
  const userNidCheck = normalizeCareerNationalId(targetUser.nationalId);
  const careerNidCheck = normalizeCareerNationalId(rawCareer?.nationalId);
  const studentCareer: StudentCareer | null =
    rawCareer &&
    !(userNidCheck.length === 14 && careerNidCheck.length === 14 && userNidCheck !== careerNidCheck)
      ? rawCareer
      : null;

  let studentExams: StudentExamSummary[] = [];
  if (studentCareer) {
    const candidateIds = new Set<string>();
    const candidatePhones = new Set<string>();
    const userNid = normalizeCareerNationalId(targetUser.nationalId);
    const careerNid = normalizeCareerNationalId(studentCareer.nationalId);
    if (userNid.length === 14) candidateIds.add(userNid);
    if (careerNid.length === 14) candidateIds.add(careerNid);
    const userPhone = normalizeCareerPhone(targetUser.phone);
    const careerPhone = normalizeCareerPhone(studentCareer.phone);
    if (userPhone) candidatePhones.add(userPhone);
    if (careerPhone) candidatePhones.add(careerPhone);
    for (const app of studentCareer.applications) {
      const ap = normalizeCareerPhone(app.phone);
      if (ap) candidatePhones.add(ap);
      const aid = normalizeCareerNationalId(app.nationalId);
      if (aid.length === 14) candidateIds.add(aid);
    }

    studentExams = await loadStudentExamsForKeys({
      candidateIds,
      candidatePhones,
      isInstructor: false,
      visibleCourses: new Set(),
    });
  }

  return (
    <DashboardShell
      role={session.user.role}
      name={session.user.name}
      title={`${fullName} — User Profile`}
    >
      <UserProfileClient
        staff={{
          email: safeUser.email,
          name: fullName,
          role: safeUser.role,
          avatarUrl: avatarUrlFor(safeUser.avatar),
          phone: safeUser.phone,
          nationalId,
          personal,
          assignedRounds,
          assignments,
          activity,
        }}
        studentCareer={studentCareer}
        studentExams={studentExams}
      />
    </DashboardShell>
  );
}
