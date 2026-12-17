import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { getStudentCareerAction } from "@/app/(dashboard)/student/actions";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { normalizeCareerNationalId, normalizeCareerPhone } from "@/lib/studentCareer";
import {
  StudentProfileClient,
  type StudentExamSummary,
} from "./student-profile-client";

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const isInstructor = role === "instructor";

  if (!isAdmin && !isInstructor) {
    redirect(homePathForRole(role));
  }

  const { id } = await params;
  let decoded = "";
  try {
    decoded = decodeURIComponent(id || "").trim();
  } catch {
    decoded = "";
  }

  const normId = normalizeCareerNationalId(decoded);
  const normPhone = normalizeCareerPhone(decoded);
  const looksLikeNationalId = normId.length === 14;

  const careerResult = decoded
    ? await getStudentCareerAction(
        looksLikeNationalId ? "" : decoded,
        looksLikeNationalId ? decoded : undefined,
      )
    : ({ success: false, error: "Invalid student identifier." } as const);

  // Resolve full cross-identifier keys (phone + nationalId) server-side for exam matching
  // without leaking contact PII to instructor browsers.
  let examSummaries: StudentExamSummary[] = [];
  if (careerResult.success && careerResult.found) {
    try {
      const candidatePhones = new Set<string>();
      const candidateIds = new Set<string>();
      if (normPhone && !looksLikeNationalId) candidatePhones.add(normPhone);
      if (looksLikeNationalId) candidateIds.add(normId);
      if (careerResult.career.phone) {
        const p = normalizeCareerPhone(careerResult.career.phone);
        if (p) candidatePhones.add(p);
      }
      for (const a of careerResult.career.applications) {
        const ap = normalizeCareerPhone(a.phone);
        if (ap) candidatePhones.add(ap);
      }
      if (careerResult.career.nationalId) {
        const nid = normalizeCareerNationalId(careerResult.career.nationalId);
        if (nid) candidateIds.add(nid);
      }

      // If contact fields were scrubbed (instructor), cross-resolve from registration sheet in memory
      const sheetId = process.env.MAIN_SPREADSHEET_ID;
      if (isInstructor && sheetId) {
        const [headers, regRows] = await Promise.all([
          readRegistrationHeaders(sheetId).catch(() => [] as string[]),
          readMainRegistrationSheet(sheetId).catch(() => [] as string[][]),
        ]);
        const lower = headers.map((h) => String(h).toLowerCase().trim());
        const idCol = lower.findIndex((h) => h === "id" || h.includes("national"));
        const phoneCol = lower.findIndex((h) => h.includes("phone"));
        for (const row of regRows) {
          const rp = normalizeCareerPhone(row[phoneCol !== -1 ? phoneCol : 5] || "");
          const rid = normalizeCareerNationalId(idCol !== -1 ? row[idCol] || "" : "");
          if ((rp && candidatePhones.has(rp)) || (rid && candidateIds.has(rid))) {
            if (rp) candidatePhones.add(rp);
            if (rid) candidateIds.add(rid);
          }
        }
      }

      const allAttempts = await getExamAttempts();
      const visibleCourses = new Set(
        [
          ...careerResult.career.applications.map((a) => normalizeCourseName(a.course) || a.course),
          ...careerResult.career.enrollments.map((e) => normalizeCourseName(e.course) || e.course),
        ]
          .map((c) => c.toLowerCase().trim())
          .filter(Boolean),
      );

      examSummaries = allAttempts
        .filter((attempt) => {
          const aid = normalizeCareerNationalId(attempt.nationalId);
          const ap = normalizeCareerPhone(attempt.phone);
          const matchById = aid.length === 14 && candidateIds.has(aid);
          const matchByPhone = ap !== "" && candidatePhones.has(ap);
          if (!matchById && !matchByPhone) return false;
          if (isInstructor) {
            // Fail closed when no courses are visible within the instructor's scope
            if (visibleCourses.size === 0) return false;
            const attemptCourse = (
              normalizeCourseName(attempt.course) ||
              attempt.course ||
              ""
            )
              .toLowerCase()
              .trim();
            return Boolean(attemptCourse && visibleCourses.has(attemptCourse));
          }
          return true;
        })
        .map((attempt) => ({
          attemptId: attempt.attemptId,
          quizId: attempt.quizId,
          course: attempt.course || "—",
          status: attempt.status,
          score: attempt.score,
          maxScore: attempt.maxScore,
          passMark: attempt.passMark,
          passed: attempt.passed,
          submittedAt: attempt.submittedAt || attempt.startedAt,
          gradedAt: attempt.gradedAt,
          screenChanges: attempt.screenChanges
            ? attempt.screenChanges.split(",").filter(Boolean).length
            : 0,
        }))
        .sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
    } catch {
      examSummaries = [];
    }
  }

  const pageTitle =
    careerResult.success && careerResult.found
      ? `${careerResult.career.displayName} — Student Profile`
      : "Student Profile";

  return (
    <DashboardShell role={role} name={session.user.name} title={pageTitle}>
      <StudentProfileClient
        role={role}
        lookupId={decoded}
        initialResult={careerResult}
        exams={examSummaries}
      />
    </DashboardShell>
  );
}
