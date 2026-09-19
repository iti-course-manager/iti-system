import { DEFAULT_SETTINGS } from "@/lib/constants";
import type {
  AttendanceState,
  DisqualificationInput,
  ScoreInput,
  StudentStatus,
  SystemSettings,
} from "@/lib/types";

/**
 * Total Score =
 *   (Bonus Points × bonusMultiplier) +
 *   (Attendance Days × attendancePoints) +
 *   Project Grade + Exam Grade + Σ(Task Grades)
 */
export function calculateTotalScore(input: ScoreInput): number {
  const bonus = input.bonusPoints * input.bonusMultiplier;
  const attendance = input.attendanceDays * input.attendancePoints;
  const tasks = input.taskGrades.reduce((sum, grade) => sum + grade, 0);
  return bonus + attendance + input.projectGrade + input.examGrade + tasks;
}

export function countAttendanceDays(
  attendance: Record<string, AttendanceState | "">,
): number {
  return Object.values(attendance).filter((state) => state === "Attended").length;
}

export function countAbsences(
  attendance: Record<string, AttendanceState | "">,
): number {
  return Object.values(attendance).filter((state) => state === "Absent").length;
}

export function countMissedTasks(tasks: (number | null)[]): number {
  return tasks.filter((grade) => grade === null || grade === undefined).length;
}

export function isDisqualified(input: DisqualificationInput): boolean {
  return (
    input.absences >= input.disqualifyAfterAbsences ||
    input.missedTasks >= input.disqualifyAfterMissedTasks
  );
}

export function resolveStudentStatus(
  attendance: Record<string, AttendanceState | "">,
  tasks: (number | null)[],
  settings: SystemSettings = DEFAULT_SETTINGS,
): StudentStatus {
  const flagged = isDisqualified({
    absences: countAbsences(attendance),
    missedTasks: countMissedTasks(tasks),
    disqualifyAfterAbsences: settings.disqualifyAfterAbsences,
    disqualifyAfterMissedTasks: settings.disqualifyAfterMissedTasks,
  });
  return flagged ? "Disqualified" : "Active";
}

export function computeStudentScore(
  attendance: Record<string, AttendanceState | "">,
  tasks: (number | null)[],
  bonusPoints: number,
  projectGrade: number,
  examGrade: number,
  settings: SystemSettings = DEFAULT_SETTINGS,
): number {
  return calculateTotalScore({
    bonusPoints,
    attendanceDays: countAttendanceDays(attendance),
    projectGrade,
    examGrade,
    taskGrades: tasks.filter((grade): grade is number => grade != null),
    attendancePoints: settings.attendancePoints,
    bonusMultiplier: settings.bonusMultiplier,
  });
}

export function todayISODate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
