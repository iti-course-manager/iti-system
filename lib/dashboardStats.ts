import {
  computeEffectiveTotal,
  getStudentStatus,
  isAbsence,
  isTaskMissing,
  parseGradeScore,
} from "@/lib/classroomStatus";
import { parseSheetDate } from "@/lib/dates";
import { computeWeightedTotal, DEFAULT_WEIGHTS, type GradeWeights } from "@/lib/grading";
import {
  matchesInterviewFilters,
  type InterviewFilterableStudent,
} from "@/lib/interviewFilter";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { isTestAccount } from "@/lib/userProfile";
import {
  normalizeEgyptianPhone,
  validateEgyptianMobile,
  validateEgyptianNationalId,
} from "@/lib/validators";
import type { RoundSettings } from "@/lib/roundSettings";

/**
 * Shared dashboard aggregation — the single place funnel and round-health
 * numbers are computed so the admin, coordinator, and instructor dashboards
 * can never disagree. Pure and import-clean (no googleapis/fs/react), so
 * server pages and unit tests share it freely.
 */

export type RegistrationFunnel = {
  total: number;
  interviewPass: number;
  waitlist: number;
  rejected: number;
  /**
   * Rows with no interview verdict yet (empty/unrecognized value). When the
   * Interview column itself is missing, every row counts as pending —
   * triage simply hasn't happened in the sheet.
   */
  pending: number;
  allocated: number;
  /** Interview-Pass rows with no Round value yet — the allocation backlog. */
  unallocatedPass: number;
};

/**
 * Applicant pipeline from the Form_Responses_1 master rows. Interview and
 * Round columns resolve by header name (case-insensitive); missing columns
 * yield zeros for their stages (fail-open).
 */
export function computeRegistrationFunnel(
  rows: string[][],
  headers: string[],
): RegistrationFunnel {
  const norm = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const interviewIdx = norm.findIndex((h) => h === "interview");
  const roundIdx = norm.findIndex((h) => h === "round");

  let interviewPass = 0;
  let waitlist = 0;
  let rejected = 0;
  let pending = 0;
  let allocated = 0;
  let unallocatedPass = 0;

  for (const row of rows) {
    const verdict =
      interviewIdx !== -1
        ? String(row[interviewIdx] ?? "").trim().toLowerCase()
        : "";
    const passed = verdict === "pass";
    if (passed) interviewPass++;
    else if (verdict === "waitlist") waitlist++;
    else if (verdict === "reject" || verdict === "rejected") rejected++;
    else pending++;
    const hasRound =
      roundIdx !== -1 && String(row[roundIdx] ?? "").trim() !== "";
    if (hasRound) allocated++;
    if (passed && !hasRound) unallocatedPass++;
  }

  return {
    total: rows.length,
    interviewPass,
    waitlist,
    rejected,
    pending,
    allocated,
    unallocatedPass,
  };
}

/** Minimal student shape for health computation (structural — no server import). */
export type HealthStudent = {
  name: string;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  quizGrade?: string;
  projectGrade?: string;
  bonusPoints?: string;
  /** Carried through for click-to-profile; never rendered. */
  phone?: string;
};

/** Shared numeric extraction (single parsing ruleset for health + histograms). */
export type StudentNumbers = {
  presentDays: number;
  taskSum: number;
  taskValues: number[];
  quiz: number | null;
  project: number | null;
  bonus: number;
};

export function studentNumbers(s: HealthStudent): StudentNumbers {
  let presentDays = 0;
  for (const cell of Object.values(s.attendance ?? {})) {
    if (isPresent(cell)) presentDays++;
  }
  let taskSum = 0;
  const taskValues: number[] = [];
  for (const cell of Object.values(s.tasks ?? {})) {
    const text = String(cell ?? "").trim();
    if (text === "") continue;
    const n = Number(text);
    if (Number.isFinite(n)) {
      taskSum += n;
      taskValues.push(n);
    }
  }
  return {
    presentDays,
    taskSum,
    taskValues,
    quiz: parseGradeScore(s.quizGrade ?? ""),
    project: parseGradeScore(s.projectGrade ?? ""),
    bonus: parseGradeScore(s.bonusPoints ?? "") ?? 0,
  };
}

/** Machine-readable disqualification gate (parallels the human reasons). */
export type DisqualCode = "absences" | "tasks" | "quiz" | "project" | "minTotal";

export type AtRiskStudent = {
  name: string;
  reasons: string[];
  codes: DisqualCode[];
  /** Carried through for click-to-profile; never rendered. */
  phone?: string;
  /** Opaque lookup token for non-admin staff views. */
  profileToken?: string;
};

/**
 * Component-level aggregates (never a pseudo-total — real totals come only
 * from computeWeightedTotal at finalize). Each average excludes blank /
 * non-numeric cells from its denominator; null when nothing was graded.
 */
export type RoundAverages = {
  quizAvg: number | null;
  projectAvg: number | null;
  taskAvg: number | null;
  /** Share (0..1) of filled attendance cells marked present; null when none. */
  attendanceRate: number | null;
};

export type RoundHealth = {
  total: number;
  pass: number;
  active: number;
  disqualified: number;
  /** Every disqualified student with the rule(s) that caught them. */
  atRisk: AtRiskStudent[];
  averages: RoundAverages;
};

const avg = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * 100) / 100;
};

function isPresent(raw: unknown): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "present" || v === "attended";
}

/**
 * Per-round health via the status engine (lib/classroomStatus.ts) with the
 * round's own thresholds — never inline absence/task loops.
 */
export function computeRoundHealth(
  students: HealthStudent[],
  settings: RoundSettings,
): RoundHealth {
  const rules = {
    maxAbsences: settings.maxAbsences,
    maxMissedTasks: settings.maxMissedTasks,
    quizMin: settings.quizMin,
    projectMin: settings.projectMin,
    minTotal: settings.minTotal ?? 0,
  };

  let pass = 0;
  let active = 0;
  let disqualified = 0;
  const atRisk: AtRiskStudent[] = [];
  const quizScores: number[] = [];
  const projectScores: number[] = [];
  const taskScores: number[] = [];
  let presentCells = 0;
  let filledAttendanceCells = 0;

  for (const s of students) {
    const attendanceCells = Object.values(s.attendance ?? {});
    const absences = attendanceCells.filter(isAbsence).length;
    for (const cell of attendanceCells) {
      if (String(cell ?? "").trim() === "") continue;
      filledAttendanceCells++;
      if (isPresent(cell)) presentCells++;
    }
    const nums = studentNumbers(s);
    const missingTasks = Object.values(s.tasks ?? {}).filter(isTaskMissing).length;
    const { quiz, project } = nums;
    const taskSum = nums.taskValues.reduce((sum, v) => sum + v, 0);
    const bonus = parseGradeScore(s.bonusPoints) ?? 0;
    const presentCount = attendanceCells.filter(isPresent).length;
    const rawTotal =
      presentCount * DEFAULT_WEIGHTS.attendanceWeight +
      taskSum * DEFAULT_WEIGHTS.tasksMultiplier +
      (project ?? 0) * DEFAULT_WEIGHTS.projectMultiplier +
      (quiz ?? 0) * DEFAULT_WEIGHTS.quizMultiplier +
      bonus * DEFAULT_WEIGHTS.bonusMultiplier;
    const effectiveTotal = computeEffectiveTotal({ quiz, project, total: rawTotal }, rules);
    taskScores.push(...nums.taskValues);
    if (quiz !== null) quizScores.push(quiz);
    if (project !== null) projectScores.push(project);
    const status = getStudentStatus(
      { absences, missingTasks, quiz, project, total: effectiveTotal },
      rules,
    );

    if (status === "Pass") pass++;
    else if (status === "Active") active++;
    else {
      disqualified++;
      const reasons: string[] = [];
      const codes: DisqualCode[] = [];
      if (absences >= rules.maxAbsences) {
        reasons.push(`${absences} absences (limit ${rules.maxAbsences})`);
        codes.push("absences");
      }
      if (missingTasks >= rules.maxMissedTasks) {
        reasons.push(
          `${missingTasks} missed tasks (limit ${rules.maxMissedTasks})`,
        );
        codes.push("tasks");
      }
      if (rules.quizMin > 0 && quiz !== null && quiz < rules.quizMin) {
        reasons.push(`quiz ${quiz} below minimum ${rules.quizMin}`);
        codes.push("quiz");
      }
      if (rules.projectMin > 0 && project !== null && project < rules.projectMin) {
        reasons.push(`project ${project} below minimum ${rules.projectMin}`);
        codes.push("project");
      }
      if ((rules.minTotal ?? 0) > 0 && effectiveTotal !== null && effectiveTotal < (rules.minTotal ?? 0)) {
        reasons.push(`total ${effectiveTotal} below minimum ${rules.minTotal}`);
        codes.push("minTotal");
      }
      atRisk.push({
        name: s.name?.trim() || "Unknown",
        reasons: reasons.length > 0 ? reasons : ["disqualified"],
        codes,
        phone: s.phone ?? "",
      });
    }
  }

  return {
    total: students.length,
    pass,
    active,
    disqualified,
    atRisk,
    averages: {
      quizAvg: avg(quizScores),
      projectAvg: avg(projectScores),
      taskAvg: avg(taskScores),
      attendanceRate:
        filledAttendanceCells > 0
          ? Math.round((presentCells / filledAttendanceCells) * 100) / 100
          : null,
    },
  };
}

/** Why disqualifications happen, tallied across rounds (multi-gate students count once in total). */
export type DisqualificationBreakdown = {
  absences: number;
  tasks: number;
  quiz: number;
  project: number;
  minTotal: number;
  total: number;
};

export function computeDisqualificationBreakdown(
  rounds: { atRisk: AtRiskStudent[] }[],
): DisqualificationBreakdown {
  const breakdown: DisqualificationBreakdown = {
    absences: 0,
    tasks: 0,
    quiz: 0,
    project: 0,
    minTotal: 0,
    total: 0,
  };
  for (const round of rounds) {
    for (const student of round.atRisk ?? []) {
      breakdown.total++;
      for (const code of student.codes ?? []) {
        breakdown[code]++;
      }
    }
  }
  return breakdown;
}

/** Per-day present counts/rates in the given day order (empty cells skipped). */
export type AttendanceDayRate = {
  day: string;
  present: number;
  total: number;
  rate: number;
};

export function computeAttendanceTrend(
  students: HealthStudent[],
  days: string[],
): AttendanceDayRate[] {
  const trend: AttendanceDayRate[] = [];
  for (const day of days) {
    let present = 0;
    let total = 0;
    for (const s of students) {
      const cell = s.attendance?.[day];
      if (String(cell ?? "").trim() === "") continue;
      total++;
      if (isPresent(cell)) present++;
    }
    if (total === 0) continue;
    trend.push({ day, present, total, rate: Math.round((present / total) * 100) / 100 });
  }
  return trend;
}

/**
 * Theoretical max total for percent bands (option A): perfect attendance,
 * ceiling on every task, project, and quiz. Bonus is deliberately excluded
 * — it is open-ended, so bonus-pushed totals clamp into the top bucket.
 */
export type RoundMaxStructure = {
  dayCount: number;
  taskCount: number;
  taskMax: number;
  projectMax: number;
  quizMax: number;
};

export function computeRoundMaxTotal(
  weights: GradeWeights,
  structure: RoundMaxStructure,
): number {
  return (
    weights.attendanceWeight * structure.dayCount +
    weights.tasksMultiplier * structure.taskMax * structure.taskCount +
    weights.projectMultiplier * structure.projectMax +
    weights.quizMultiplier * structure.quizMax
  );
}

/** Percent-of-max grade bands for finalized rounds (weights = stored ones). */
export type GradeHistogram = {
  bands: { label: string; count: number }[];
  /** Theoretical max total (option A denominator). */
  max: number;
  evaluated: number;
  skipped: number;
};

const HISTOGRAM_BANDS = [
  { label: "<60%", below: 0.6 },
  { label: "60–70%", below: 0.7 },
  { label: "70–85%", below: 0.85 },
  { label: "85%+", below: Infinity },
];

export function computeGradeHistogram(
  students: HealthStudent[],
  weights: GradeWeights,
  structure: RoundMaxStructure,
): GradeHistogram {
  const max = computeRoundMaxTotal(weights, structure);
  const bands = HISTOGRAM_BANDS.map((b) => ({ label: b.label, count: 0 }));
  let evaluated = 0;
  const skipped = 0;
  if (max <= 0) {
    return { bands, max, evaluated, skipped: students.length };
  }
  for (const s of students) {
    const nums = studentNumbers(s);
    // Blank grades contributed 0 to the sheet total (parseFloat("") || 0),
    // so nulls become 0 here — reproducing sheet math exactly.
    const total = computeWeightedTotal(
      {
        presentDays: nums.presentDays,
        taskSum: nums.taskSum,
        projectGrade: nums.project ?? 0,
        examGrade: nums.quiz ?? 0,
        bonus: nums.bonus,
      },
      weights,
    );
    const pct = total / max;
    const band = HISTOGRAM_BANDS.findIndex((b) => pct < b.below);
    bands[band === -1 ? bands.length - 1 : band].count++;
    evaluated++;
  }
  return { bands, max, evaluated, skipped };
}

/** Weekly applicant buckets (Monday-start, ascending) for trend charts. */
export type TrendBucket = {
  /** Monday date as YYYY-MM-DD (sort key). */
  key: string;
  /** Monday date as DD/MM (axis label). */
  label: string;
  count: number;
};

export function bucketRegistrationsByWeek(timestamps: string[]): TrendBucket[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const ts of timestamps) {
    const date = parseSheetDate(String(ts ?? ""));
    if (!date) continue;
    const mondayOffset = (date.getDay() + 6) % 7;
    const monday = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() - mondayOffset,
    );
    const pad = (n: number) => String(n).padStart(2, "0");
    const key = `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { label: `${pad(monday.getDate())}/${pad(monday.getMonth() + 1)}`, count: 1 });
  }
  return [...counts.entries()]
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Applied vs allocated applicants per normalized course. */
export type CourseMix = {
  course: string;
  applied: number;
  allocated: number;
};

export function computeCourseMix(
  rows: string[][],
  headers: string[],
): CourseMix[] {
  const norm = headers.map((h) => String(h ?? "").toLowerCase().trim());
  let courseIdx = norm.findIndex(
    (h) => h.includes("course") || h.includes("track"),
  );
  // Legacy positional column (see AGENTS.md allocator row mapper).
  if (courseIdx === -1) courseIdx = 9;
  const roundIdx = norm.findIndex((h) => h === "round");

  const map = new Map<string, CourseMix>();
  for (const row of rows) {
    const course = normalizeCourseName(String(row[courseIdx] ?? ""));
    if (!course) continue;
    const entry = map.get(course) ?? { course, applied: 0, allocated: 0 };
    entry.applied++;
    if (roundIdx !== -1 && String(row[roundIdx] ?? "").trim() !== "") {
      entry.allocated++;
    }
    map.set(course, entry);
  }
  return [...map.values()].sort((a, b) => b.applied - a.applied);
}

/**
 * Registration data quality (admin): invalid contact cells + duplicate
 * phones. Blanks are skipped (missing ≠ wrong); duplicate matching uses
 * normalized digits so +20/spacing variants still cluster. Counts only —
 * never the numbers themselves.
 */
export type DataQuality = {
  total: number;
  invalidPhones: number;
  invalidIds: number;
  duplicateClusters: number;
  duplicateRows: number;
};

export function computeDataQuality(
  rows: string[][],
  headers: string[],
): DataQuality {
  const norm = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const nationalIdx = norm.findIndex(
    (h) => h === "id" || h.includes("national"),
  );
  // Legacy positional phone column (see AGENTS.md allocator row mapper).
  const phoneIdx = 5;

  let invalidPhones = 0;
  let invalidIds = 0;
  const phoneGroups = new Map<string, number>();

  for (const row of rows) {
    const phone = String(row[phoneIdx] ?? "").trim();
    if (phone !== "") {
      if (!validateEgyptianMobile(phone).valid) invalidPhones++;
      const digits = normalizeEgyptianPhone(phone);
      if (digits !== "") {
        phoneGroups.set(digits, (phoneGroups.get(digits) ?? 0) + 1);
      }
    }
    if (nationalIdx !== -1) {
      const id = String(row[nationalIdx] ?? "").trim();
      if (id !== "" && !validateEgyptianNationalId(id).valid) invalidIds++;
    }
  }

  let duplicateClusters = 0;
  let duplicateRows = 0;
  for (const size of phoneGroups.values()) {
    if (size > 1) {
      duplicateClusters++;
      duplicateRows += size;
    }
  }

  return {
    total: rows.length,
    invalidPhones,
    invalidIds,
    duplicateClusters,
    duplicateRows,
  };
}

/** Minimal assignment shape for scoreboard attribution (structural). */
export type ScoreboardAssignment = {
  id: string;
  course: string;
  university: string;
  faculty: string;
  universities?: string[];
  faculties?: string[];
  startDate: string;
  endDate: string;
  instructors: string[];
};

export type AssignmentScore = {
  assignmentId: string;
  course: string;
  instructors: string[];
  scoped: number;
  triaged: number;
  pass: number;
  passRate: number | null;
};

export type InstructorScore = {
  email: string;
  scoped: number;
  triaged: number;
  pass: number;
  passRate: number | null;
};

export type InterviewScoreboard = {
  assignments: AssignmentScore[];
  instructors: InstructorScore[];
  /** Rows matching no assignment scope (organic/direct — never dropped). */
  unattributed: number;
};

/**
 * Pass rates per interview assignment + per instructor, attributed with the
 * shared matchesInterviewFilters predicate (same rows instructors saw).
 * First-match wins on overlapping scopes; rates run over triaged rows only.
 */
export function computeInterviewScoreboard(
  rows: string[][],
  headers: string[],
  assignments: ScoreboardAssignment[],
): InterviewScoreboard {
  const norm = headers.map((h) => String(h ?? "").toLowerCase().trim());
  let courseIdx = norm.findIndex(
    (h) => h.includes("course") || h.includes("track"),
  );
  if (courseIdx === -1) courseIdx = 9;
  const interviewIdx = norm.findIndex((h) => h === "interview");

  const scores = new Map<string, AssignmentScore>();
  for (const a of assignments) {
    scores.set(a.id, {
      assignmentId: a.id,
      course: a.course,
      instructors: a.instructors ?? [],
      scoped: 0,
      triaged: 0,
      pass: 0,
      passRate: null,
    });
  }

  let unattributed = 0;

  for (const row of rows) {
    const course = normalizeCourseName(String(row[courseIdx] ?? "")) ?? "";
    const student: InterviewFilterableStudent = {
      course,
      university: String(row[6] ?? ""),
      faculty: String(row[7] ?? ""),
      timestamp: String(row[0] ?? ""),
    };
    const verdict =
      interviewIdx !== -1
        ? String(row[interviewIdx] ?? "").trim().toLowerCase()
        : "";
    const matched = assignments.find((a) =>
      matchesInterviewFilters(student, {
        course: a.course,
        university: a.universities?.length ? a.universities : a.university,
        faculty: a.faculties?.length ? a.faculties : a.faculty,
        startDate: a.startDate,
        endDate: a.endDate,
      }),
    );
    if (!matched) {
      unattributed++;
      continue;
    }
    const score = scores.get(matched.id);
    if (!score) continue;
    score.scoped++;
    if (verdict !== "") {
      score.triaged++;
      if (verdict === "pass") score.pass++;
    }
  }

  const rate = (pass: number, triaged: number): number | null =>
    triaged > 0 ? Math.round((pass / triaged) * 100) / 100 : null;

  const instructorMap = new Map<string, InstructorScore>();
  for (const score of scores.values()) {
    score.passRate = rate(score.pass, score.triaged);
    for (const rawEmail of score.instructors) {
      const email = String(rawEmail ?? "").toLowerCase().trim();
      if (!email) continue;
      const agg =
        instructorMap.get(email) ?? { email, scoped: 0, triaged: 0, pass: 0, passRate: null };
      agg.scoped += score.scoped;
      agg.triaged += score.triaged;
      agg.pass += score.pass;
      instructorMap.set(email, agg);
    }
  }
  for (const agg of instructorMap.values()) {
    agg.passRate = rate(agg.pass, agg.triaged);
  }

  return {
    assignments: [...scores.values()],
    instructors: [...instructorMap.values()].sort((a, b) => b.scoped - a.scoped),
    unattributed,
  };
}

/** Staff with profile fields still missing (test accounts exempt). */
export type ProfileGap = {
  email: string;
  name: string;
  missing: ("name" | "phone" | "nationalId" | "avatar")[];
};

export function computeProfileGaps(
  users: { email: string; name: string; phone: string; nationalId: string; avatar: string }[],
): ProfileGap[] {
  const gaps: ProfileGap[] = [];
  for (const u of users) {
    if (isTestAccount(u.email ?? "")) continue;
    const missing: ProfileGap["missing"] = [];
    if (String(u.name ?? "").trim() === "") missing.push("name");
    if (String(u.phone ?? "").trim() === "") missing.push("phone");
    if (String(u.nationalId ?? "").trim() === "") missing.push("nationalId");
    if (String(u.avatar ?? "").trim() === "") missing.push("avatar");
    if (missing.length > 0) {
      gaps.push({ email: u.email, name: u.name?.trim() || u.email, missing });
    }
  }
  return gaps;
}

/** One-line ops state for the admin command strip (all inputs precomputed). */
export type OpsSummary = {
  expiredAssignments: number;
  endingSoonAssignments: number;
  staleRounds: string[];
  emptyRounds: string[];
  failedJobs: number;
};

export function computeOpsSummary(input: {
  assignments: { course: string; endDate: string }[];
  rounds: { name: string; total: number; hasAttendanceData: boolean }[];
  failedJobs: number;
  now?: number;
}): OpsSummary {
  const now = input.now ?? Date.now();
  let expiredAssignments = 0;
  let endingSoonAssignments = 0;
  for (const a of input.assignments ?? []) {
    const urgency = classifyAssignmentEnd(a.endDate, now);
    if (urgency === "expired") expiredAssignments++;
    else if (urgency === "endingSoon") endingSoonAssignments++;
  }
  return {
    expiredAssignments,
    endingSoonAssignments,
    staleRounds: (input.rounds ?? [])
      .filter((r) => r.total > 0 && !r.hasAttendanceData)
      .map((r) => r.name),
    emptyRounds: (input.rounds ?? []).filter((r) => r.total === 0).map((r) => r.name),
    failedJobs: input.failedJobs,
  };
}

/** Interview-assignment window state relative to `now` (test-seeded). */
export type AssignmentUrgency = "expired" | "endingSoon" | "ok" | "noDate";

const DAY_MS = 86_400_000;

export function classifyAssignmentEnd(
  endDate: string,
  now: number = Date.now(),
): AssignmentUrgency {
  const end = parseSheetDate(String(endDate ?? ""));
  if (!end) return "noDate";
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (end.getTime() < today.getTime()) return "expired";
  if (end.getTime() - today.getTime() <= 7 * DAY_MS) return "endingSoon";
  return "ok";
}

/** Staffing gaps for the admin panel (structural user shape — no server import). */
export type CoverageUser = {
  email: string;
  name: string;
  role: string;
  assignedRounds: string[];
};

export type StaffCoverage = {
  adminCount: number;
  instructorCount: number;
  coordinatorCount: number;
  unassignedInstructors: { email: string; name: string }[];
  /** Round tabs no instructor/coordinator is assigned to. */
  uncoveredRounds: string[];
};

export function computeStaffCoverage(
  users: CoverageUser[],
  roundNames: string[],
): StaffCoverage {
  let adminCount = 0;
  let instructorCount = 0;
  let coordinatorCount = 0;
  const unassignedInstructors: { email: string; name: string }[] = [];
  const covered = new Set<string>();

  for (const u of users) {
    const rounds = u.assignedRounds ?? [];
    if (u.role === "admin" || u.role === "system_admin") {
      adminCount++;
    } else if (u.role === "instructor") {
      instructorCount++;
      if (rounds.length === 0) {
        unassignedInstructors.push({ email: u.email, name: u.name });
      }
      for (const r of rounds) covered.add(r);
    } else if (u.role === "coordinator") {
      coordinatorCount++;
      for (const r of rounds) covered.add(r);
    }
  }

  return {
    adminCount,
    instructorCount,
    coordinatorCount,
    unassignedInstructors,
    uncoveredRounds: roundNames.filter((r) => !covered.has(r)),
  };
}
