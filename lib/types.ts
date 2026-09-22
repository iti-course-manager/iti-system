export type UserRole = "system_admin" | "admin" | "coordinator" | "instructor";

export type AttendanceState = "Attended" | "Absent" | "Excused";

export type InterviewResult = "Pending" | "Pass" | "Fail";

export type StudentStatus = "Active" | "Disqualified";

export interface SystemSettings {
  attendancePoints: number;
  bonusMultiplier: number;
  tasksPerCourse: number;
  disqualifyAfterAbsences: number;
  disqualifyAfterMissedTasks: number;
}

export interface RegistrationStudent {
  name: string;
  phone: string;
  email?: string;
  round?: string;
  course?: string;
  track?: string;
  year?: string;
  raw: Record<string, string>;
}

export interface ProjectGradeRecord {
  name: string;
  phone: string;
  projectGrade: number;
}

export interface CourseStudent {
  rowIndex: number;
  name: string;
  phone: string;
  email?: string;
  round?: string;
  interview: InterviewResult;
  attendance: Record<string, AttendanceState | "">;
  tasks: (number | null)[];
  bonusPoints: number;
  projectGrade: number;
  examGrade: number;
  totalScore: number;
  status: StudentStatus;
  notes?: string;
}

export interface CourseSheetMeta {
  title: string;
  sheetId: number;
  days: string[];
  taskCount: number;
}

export interface ScoreInput {
  bonusPoints: number;
  attendanceDays: number;
  projectGrade: number;
  examGrade: number;
  taskGrades: number[];
  attendancePoints: number;
  bonusMultiplier: number;
}

export interface DisqualificationInput {
  absences: number;
  missedTasks: number;
  disqualifyAfterAbsences: number;
  disqualifyAfterMissedTasks: number;
}
