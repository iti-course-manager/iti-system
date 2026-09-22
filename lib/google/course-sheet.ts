import { COURSE_FIXED_HEADERS } from "@/lib/constants";
import {
  appendSheetValues,
  getSheetValues,
  matchProjectGrade,
  parseCourseMeta,
  updateSheetValues,
} from "@/lib/google/sheets";
import { computeStudentScore, resolveStudentStatus, todayISODate } from "@/lib/engine/scoring";
import type {
  AttendanceState,
  CourseStudent,
  InterviewResult,
  ProjectGradeRecord,
  RegistrationStudent,
  StudentStatus,
  SystemSettings,
  UserRole,
} from "@/lib/types";

function columnLetter(index: number): string {
  let letter = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

export function parseCourseStudents(
  values: string[][],
  settings: SystemSettings,
): CourseStudent[] {
  if (!values.length) return [];
  const headers = values[0];
  const meta = parseCourseMeta("", 0, headers);

  const indexOf = (name: string) => headers.indexOf(name);

  return values.slice(1).map((row, offset) => {
    const attendance: Record<string, AttendanceState | ""> = {};
    for (const day of meta.days) {
      attendance[day] = (row[indexOf(`Attendance ${day}`)] as AttendanceState) || "";
    }

    const tasks = Array.from({ length: meta.taskCount }, (_, index) => {
      const raw = row[indexOf(`Task ${index + 1}`)];
      return raw === undefined || raw === "" ? null : Number(raw);
    });

    const student: CourseStudent = {
      rowIndex: offset + 2,
      name: row[indexOf("Name")] ?? "",
      phone: row[indexOf("Phone")] ?? "",
      email: row[indexOf("Email")] ?? "",
      round: row[indexOf("Round")] ?? "",
      interview: (row[indexOf("Interview")] as InterviewResult) || "Pending",
      attendance,
      tasks,
      bonusPoints: Number(row[indexOf("Bonus Points")] || 0),
      projectGrade: Number(row[indexOf("Project Grade")] || 0),
      examGrade: Number(row[indexOf("Exam Grade")] || 0),
      totalScore: 0,
      status: (row[indexOf("Status")] as StudentStatus) || "Active",
      notes: row[indexOf("Notes")] ?? "",
    };

    student.totalScore = computeStudentScore(
      student.attendance,
      student.tasks,
      student.bonusPoints,
      student.projectGrade,
      student.examGrade,
      settings,
    );
    student.status = resolveStudentStatus(student.attendance, student.tasks, settings);
    return student;
  });
}

export async function getCourseStudents(
  title: string,
  settings: SystemSettings,
): Promise<CourseStudent[]> {
  const values = await getSheetValues(`'${title}'`);
  return parseCourseStudents(values, settings);
}

export async function pushAcceptedStudents(
  title: string,
  students: RegistrationStudent[],
  grades: ProjectGradeRecord[],
  days: string[],
  taskCount: number,
): Promise<void> {
  const rows = students.map((student) => {
    const identity = [
      student.name,
      student.phone,
      student.email ?? "",
      student.round ?? "",
      "Pass",
    ];
    const trailing = [
      0,
      matchProjectGrade(student, grades),
      0,
      0,
      "Active",
      "",
    ];
    return [
      ...identity,
      ...Array(days.length).fill(""),
      ...Array(taskCount).fill(""),
      ...trailing,
    ];
  });

  if (!rows.length) return;
  await appendSheetValues(`'${title}'!A1`, rows);
}

export function assertAttendanceWriteAllowed(
  role: UserRole,
  day: string,
  now = new Date(),
): void {
  if (['admin', 'system_admin'].includes(role)) return;
  if (day !== todayISODate(now)) {
    throw new Error("Coordinators can only record attendance for today's date.");
  }
}

export async function writeAttendanceCell(
  title: string,
  rowIndex: number,
  day: string,
  value: AttendanceState | "",
  role: UserRole,
): Promise<void> {
  assertAttendanceWriteAllowed(role, day);
  const headers = (await getSheetValues(`'${title}'!A1:ZZ1`))[0] ?? [];
  const columnIndex = headers.indexOf(`Attendance ${day}`);
  if (columnIndex === -1) {
    throw new Error(`Attendance column for ${day} was not found.`);
  }
  await updateSheetValues(
    `'${title}'!${columnLetter(columnIndex)}${rowIndex}`,
    [[value]],
  );
}

export async function writeTaskGrade(
  title: string,
  rowIndex: number,
  taskNumber: number,
  value: number | "",
): Promise<void> {
  const headers = (await getSheetValues(`'${title}'!A1:ZZ1`))[0] ?? [];
  const columnIndex = headers.indexOf(`Task ${taskNumber}`);
  if (columnIndex === -1) {
    throw new Error(`Task ${taskNumber} column was not found.`);
  }
  await updateSheetValues(
    `'${title}'!${columnLetter(columnIndex)}${rowIndex}`,
    [[value]],
  );
}

export const COURSE_TRAILING_HEADERS = COURSE_FIXED_HEADERS.trailing;
