import type { SystemSettings } from "@/lib/types";

export const DEFAULT_SETTINGS: SystemSettings = {
  attendancePoints: 10,
  bonusMultiplier: 2,
  tasksPerCourse: 4,
  disqualifyAfterAbsences: 2,
  disqualifyAfterMissedTasks: 3,
};

export const ATTENDANCE_STATES = ["Attended", "Absent", "Excused"] as const;

export const SHEET_TABS = {
  registration: process.env.GOOGLE_REGISTRATION_SHEET_NAME ?? "Registration",
  projectGrades: process.env.GOOGLE_GRADES_SHEET_NAME ?? "Project Grades",
  settings: process.env.GOOGLE_SETTINGS_SHEET_NAME ?? "Settings",
} as const;

export const COURSE_FIXED_HEADERS = {
  identity: ["Name", "Phone", "Email", "Round", "Interview"] as const,
  trailing: [
    "Bonus Points",
    "Project Grade",
    "Exam Grade",
    "Total Score",
    "Status",
    "Notes",
  ] as const,
};

export const APP_NAME = "ITI Course Manager";
