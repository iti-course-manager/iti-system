import { getSystemUsers } from "@/lib/users";
import { avatarUrlFor, displayNameOf, isTestAccount } from "@/lib/userProfile";
import { displayNationalId } from "@/lib/nationalIdSecurity";
import { getRecentActivity } from "@/lib/activityLogStore";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import {
  getAssignmentsForInstructor,
  getInterviewAssignments,
} from "@/lib/interviewAssignments";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { parseScreenChangesPayload } from "@/lib/screenChange";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import {
  normalizeCareerNationalId,
  normalizeCareerPhone,
  type StudentCareer,
} from "@/lib/studentCareer";
import { loadStudentPortal } from "@/lib/studentPortalData";
import { getCertificatesForStudent } from "@/lib/certificateStore";
import {
  findMatchingSystemUser,
  type LinkedStaffProfile,
  type StaffActivitySummary,
  type StudentExamSummary,
} from "@/lib/userStudentMatch";
import type { UserRole } from "@/lib/types";

export async function loadStaffActivity(
  actorEmail: string,
  limit = 40,
): Promise<StaffActivitySummary[]> {
  const target = actorEmail.toLowerCase().trim();
  if (!target) return [];
  try {
    const entries = await getRecentActivity(250);
    return entries
      .filter((e) => String(e.actor || "").toLowerCase().trim() === target)
      .slice(0, limit)
      .map((e) => ({
        at: e.at,
        action: e.action,
        round: e.round,
        course: "",
        detail: e.detail,
      }));
  } catch {
    return [];
  }
}

export async function loadStudentExamsForKeys(params: {
  candidateIds: ReadonlySet<string>;
  candidatePhones: ReadonlySet<string>;
  isInstructor: boolean;
  visibleCourses: ReadonlySet<string>;
}): Promise<StudentExamSummary[]> {
  try {
    const allAttempts = await getExamAttempts();
    return allAttempts
      .filter((attempt) => {
        const aid = normalizeCareerNationalId(attempt.nationalId);
        const ap = normalizeCareerPhone(attempt.phone);
        const matchById = aid.length === 14 && params.candidateIds.has(aid);
        const matchByPhone = ap !== "" && params.candidatePhones.has(ap);
        if (!matchById && !matchByPhone) return false;

        if (params.isInstructor) {
          // Fail closed when no courses are visible within the instructor's scope
          if (params.visibleCourses.size === 0) return false;
          const attemptCourse = (
            normalizeCourseName(attempt.course) ||
            attempt.course ||
            ""
          )
            .toLowerCase()
            .trim();
          return Boolean(attemptCourse && params.visibleCourses.has(attemptCourse));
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
        screenChanges: parseScreenChangesPayload(attempt.screenChanges)?.count ?? 0,
      }))
      .sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
  } catch {
    return [];
  }
}

export async function loadLinkedStaffProfile(params: {
  viewerRole: UserRole;
  nationalId?: string;
  phone?: string;
  emails?: readonly string[];
}): Promise<LinkedStaffProfile | null> {
  try {
    const users = await getSystemUsers();
    const matched = findMatchingSystemUser(users, {
      nationalId: params.nationalId,
      phone: params.phone,
      emails: params.emails,
    });
    if (!matched) return null;

    const isAdminViewer =
      params.viewerRole === "admin" || params.viewerRole === "system_admin";

    if (!isAdminViewer) {
      return {
        email: "",
        name: displayNameOf(matched),
        role: matched.role as UserRole,
        avatarUrl: null,
        phone: "",
        nationalId: "",
        assignedRounds: [],
        interviewAssignments: [],
        recentActivity: [],
        canOpenUserProfile: false,
        fullDetailsVisible: false,
      };
    }

    const [finalizedList, allAssignments, recentActivity] = await Promise.all([
      getFinalizedRounds().catch(() => []),
      getInterviewAssignments().catch(() => []),
      loadStaffActivity(matched.email, 30),
    ]);

    const finalizedSet = new Set(finalizedList.map((f) => f.round));
    const assignedRounds = (matched.assignedRounds ?? [])
      .map((r) => r.trim())
      .filter(Boolean)
      .map((round) => ({
        round,
        finalized: finalizedSet.has(round),
      }));

    const interviewAssignments = getAssignmentsForInstructor(
      allAssignments,
      matched.email,
    ).map((a) => ({
      id: a.id,
      course: a.course,
      startDate: a.startDate,
      endDate: a.endDate,
      university: a.university,
      faculty: a.faculty,
    }));

    return {
      email: matched.email,
      name: displayNameOf(matched),
      role: matched.role as UserRole,
      avatarUrl: avatarUrlFor(matched.avatar),
      phone: matched.phone,
      nationalId: displayNationalId(matched.nationalId, params.viewerRole),
      assignedRounds,
      interviewAssignments,
      recentActivity,
      canOpenUserProfile: params.viewerRole === "system_admin",
      fullDetailsVisible: true,
    };
  } catch {
    return null;
  }
}

export async function loadOwnStudentCareerForStaff(params: {
  email: string;
  role: UserRole;
  nationalId: string;
  phone: string;
  name: string;
}): Promise<{ career: StudentCareer; exams: StudentExamSummary[] } | null> {
  if (isTestAccount(params.email)) return null;
  const normId = normalizeCareerNationalId(params.nationalId);
  const normPhone = normalizeCareerPhone(params.phone);
  if (normId.length !== 14) return null;

  try {
    const view = await loadStudentPortal({
      nationalId: normId,
      phone: normPhone,
      name: params.name,
      exp: Date.now() + 60_000,
    });
    if (!view.found) return null;

    const careerId = normalizeCareerNationalId(view.career.nationalId);
    if (careerId !== normId) return null;

    const isAdmin = params.role === "admin" || params.role === "system_admin";
    if (!isAdmin) {
      if (normPhone.length < 10) return null;
      const phoneMatched =
        normalizeCareerPhone(view.career.phone) === normPhone ||
        view.career.applications.some((app) => normalizeCareerPhone(app.phone) === normPhone);
      if (!phoneMatched) return null;
      const staffEmail = params.email.toLowerCase().trim();
      const emailMatched =
        Boolean(staffEmail) &&
        view.career.applications.some(
          (app) => String(app.email || "").toLowerCase().trim() === staffEmail,
        );
      if (!emailMatched) return null;
    }

    const certs =
      view.career.nationalId !== ""
        ? await getCertificatesForStudent(view.career.nationalId).catch(() => [])
        : [];

    const career: StudentCareer = {
      ...view.career,
      certificates: certs,
      summary: {
        ...view.career.summary,
        certificateCount: certs.filter((c) => c.status === "issued").length,
      },
    };

    const candidateIds = new Set<string>();
    const candidatePhones = new Set<string>();
    if (normId.length === 14) candidateIds.add(normId);
    if (career.nationalId.length === 14) candidateIds.add(career.nationalId);
    if (normPhone) candidatePhones.add(normPhone);
    if (career.phone) candidatePhones.add(normalizeCareerPhone(career.phone));
    for (const app of career.applications) {
      const ap = normalizeCareerPhone(app.phone);
      if (ap) candidatePhones.add(ap);
      const aid = normalizeCareerNationalId(app.nationalId);
      if (aid.length === 14) candidateIds.add(aid);
    }

    const exams = await loadStudentExamsForKeys({
      candidateIds,
      candidatePhones,
      isInstructor: false,
      visibleCourses: new Set(),
    });

    return { career, exams };
  } catch {
    return null;
  }
}
