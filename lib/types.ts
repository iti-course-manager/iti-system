export type UserRole = "system_admin" | "admin" | "coordinator" | "instructor";

export interface SystemSettings {
  attendancePoints: number;
  bonusMultiplier: number;
  tasksPerCourse: number;
  disqualifyAfterAbsences: number;
  disqualifyAfterMissedTasks: number;
}