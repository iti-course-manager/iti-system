import { DEFAULT_SETTINGS } from "@/lib/constants";
import { computeStudentScore, resolveStudentStatus, todayISODate } from "@/lib/engine/scoring";
import type { CourseStudent, RegistrationStudent } from "@/lib/types";

const today = todayISODate();

export const MOCK_REGISTRATION: RegistrationStudent[] = [
  {
    name: "Nour Hassan",
    phone: "01011112222",
    email: "nour@example.com",
    round: "Round 45",
    course: "Full Stack Web",
    year: "2026",
    raw: {},
  },
  {
    name: "Omar Khaled",
    phone: "01033334444",
    email: "omar@example.com",
    round: "Round 45",
    course: "Full Stack Web",
    year: "2026",
    raw: {},
  },
  {
    name: "Salma Adel",
    phone: "01055556666",
    email: "salma@example.com",
    round: "Round 44",
    course: "UI/UX",
    year: "2026",
    raw: {},
  },
  {
    name: "Youssef Tarek",
    phone: "01077778888",
    email: "youssef@example.com",
    round: "Round 45",
    course: "Full Stack Web",
    year: "2026",
    raw: {},
  },
];

function student(partial: Omit<CourseStudent, "totalScore" | "status">): CourseStudent {
  return {
    ...partial,
    totalScore: computeStudentScore(
      partial.attendance,
      partial.tasks,
      partial.bonusPoints,
      partial.projectGrade,
      partial.examGrade,
      DEFAULT_SETTINGS,
    ),
    status: resolveStudentStatus(partial.attendance, partial.tasks, DEFAULT_SETTINGS),
  };
}

export const MOCK_CLASSROOM: CourseStudent[] = [
  student({
    rowIndex: 2,
    name: "Nour Hassan",
    phone: "01011112222",
    email: "nour@example.com",
    round: "Round 45",
    interview: "Pass",
    attendance: { "2026-09-17": "Attended", "2026-09-18": "Attended", [today]: "Attended" },
    tasks: [18, 20, 16, null],
    bonusPoints: 3,
    projectGrade: 22,
    examGrade: 18,
    notes: "",
  }),
  student({
    rowIndex: 3,
    name: "Omar Khaled",
    phone: "01033334444",
    email: "omar@example.com",
    round: "Round 45",
    interview: "Pass",
    attendance: { "2026-09-17": "Absent", "2026-09-18": "Absent", [today]: "" },
    tasks: [10, null, null, null],
    bonusPoints: 0,
    projectGrade: 15,
    examGrade: 8,
    notes: "At risk",
  }),
  student({
    rowIndex: 4,
    name: "Youssef Tarek",
    phone: "01077778888",
    email: "youssef@example.com",
    round: "Round 45",
    interview: "Pass",
    attendance: { "2026-09-17": "Attended", "2026-09-18": "Excused", [today]: "" },
    tasks: [20, 19, 17, 18],
    bonusPoints: 5,
    projectGrade: 24,
    examGrade: 21,
    notes: "",
  }),
];

export const MOCK_COURSE_DAYS = ["2026-09-17", "2026-09-18", today];
export const MOCK_COURSE_TITLE = "FS-Web Round 45";
