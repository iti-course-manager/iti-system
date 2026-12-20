import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { getStudentCareerAction } from "@/app/(dashboard)/student/actions";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { normalizeCareerNationalId, normalizeCareerPhone } from "@/lib/studentCareer";
import { PROFILE_TOKEN_PREFIX, verifyStudentProfileToken } from "@/lib/studentProfileToken";
import {
  loadLinkedStaffProfile,
  loadStudentExamsForKeys,
} from "@/lib/unifiedProfile";
import type { LinkedStaffProfile, StudentExamSummary } from "@/lib/userStudentMatch";
import { StudentProfileClient } from "./student-profile-client";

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

  const isProfileToken = decoded.startsWith(PROFILE_TOKEN_PREFIX);
  const verifiedToken = isProfileToken
    ? verifyStudentProfileToken(decoded, undefined, isAdmin ? undefined : (session.user.email || ""))
    : null;
  const normId = verifiedToken
    ? verifiedToken.nationalId
    : isAdmin && !isProfileToken
      ? normalizeCareerNationalId(decoded)
      : "";
  const normPhone = verifiedToken
    ? verifiedToken.phone
    : isAdmin && !isProfileToken
      ? normalizeCareerPhone(decoded)
      : "";
  const looksLikeNationalId = normId.length === 14;

  const careerResult = !isAdmin
    ? isProfileToken && verifiedToken
      ? await getStudentCareerAction("", undefined, decoded)
      : ({ success: false, error: "Invalid or expired student profile link." } as const)
    : isProfileToken
      ? verifiedToken
        ? await getStudentCareerAction(verifiedToken.phone, verifiedToken.nationalId || undefined, decoded)
        : ({ success: false, error: "Invalid or expired student profile link." } as const)
      : decoded
        ? await getStudentCareerAction(
            looksLikeNationalId ? "" : decoded,
            looksLikeNationalId ? decoded : undefined,
          )
        : ({ success: false, error: "Invalid student identifier." } as const);

  // Resolve full cross-identifier keys (phone + nationalId) server-side for exam & dual-identity matching
  // without leaking contact PII to instructor browsers.
  let examSummaries: StudentExamSummary[] = [];
  let linkedStaff: LinkedStaffProfile | null = null;
  if (careerResult.success && careerResult.found) {
    try {
      const candidatePhones = new Set<string>();
      const candidateIds = new Set<string>();
      const candidateEmails: string[] = [];
      if (normPhone) candidatePhones.add(normPhone);
      if (looksLikeNationalId) candidateIds.add(normId);
      if (careerResult.career.phone) {
        const p = normalizeCareerPhone(careerResult.career.phone);
        if (p) candidatePhones.add(p);
      }
      for (const a of careerResult.career.applications) {
        const ap = normalizeCareerPhone(a.phone);
        if (ap) candidatePhones.add(ap);
        const ae = String(a.email || "").trim();
        if (ae) candidateEmails.push(ae);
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
          if (candidateIds.size > 0 && rid.length === 14 && !candidateIds.has(rid)) {
            continue;
          }
          if ((rp && candidatePhones.has(rp)) || (rid && candidateIds.has(rid))) {
            if (rp) candidatePhones.add(rp);
            if (rid.length === 14 && (candidateIds.size === 0 || candidateIds.has(rid))) {
              candidateIds.add(rid);
            }
          }
        }
      }

      const visibleCourses = new Set(
        [
          ...careerResult.career.applications.map((a) => normalizeCourseName(a.course) || a.course),
          ...careerResult.career.enrollments.map((e) => normalizeCourseName(e.course) || e.course),
        ]
          .map((c) => c.toLowerCase().trim())
          .filter(Boolean),
      );

      [examSummaries, linkedStaff] = await Promise.all([
        loadStudentExamsForKeys({
          candidateIds,
          candidatePhones,
          isInstructor,
          visibleCourses,
        }),
        loadLinkedStaffProfile({
          viewerRole: role,
          nationalId: careerResult.career.nationalId || [...candidateIds][0],
          phone: careerResult.career.phone || [...candidatePhones][0],
          emails: candidateEmails,
        }),
      ]);
    } catch {
      examSummaries = [];
      linkedStaff = null;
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
        linkedStaff={linkedStaff}
      />
    </DashboardShell>
  );
}
