import type { SystemSettings } from "@/lib/types";

export const DEFAULT_SETTINGS: SystemSettings = {
  attendancePoints: 10,
  bonusMultiplier: 2,
  tasksPerCourse: 4,
  disqualifyAfterAbsences: 2,
  disqualifyAfterMissedTasks: 3,
};

export const APP_NAME = "ITI Course Manager";