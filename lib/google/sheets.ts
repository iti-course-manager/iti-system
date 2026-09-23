import { COURSE_FIXED_HEADERS, DEFAULT_SETTINGS, SHEET_TABS } from "@/lib/constants";
import { getSheetsClient, getSpreadsheetId } from "@/lib/google/client";
import { cache } from "react";
import type {
  CourseSheetMeta,
  ProjectGradeRecord,
  RegistrationStudent,
  SystemSettings,
} from "@/lib/types";

function rowsToObjects(values: string[][]): Record<string, string>[] {
  if (!values.length) return [];
  const [headerRow, ...dataRows] = values;
  const headers = headerRow.map((header) => header.trim());

  return dataRows
    .filter((row) => row.some((cell) => String(cell).trim() !== ""))
    .map((row) => {
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        record[header] = String(row[index] ?? "").trim();
      });
      return record;
    });
}

function pick(record: Record<string, string>, keys: string[]): string {
  const normalized = Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]),
  );
  for (const key of keys) {
    const value = normalized[key.toLowerCase()];
    if (value) return value;
  }
  return "";
}

export const getSheetValues = cache(async (range: string): Promise<string[][]> => {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: getSpreadsheetId(),
    range,
  });
  return (response.data.values as string[][] | undefined) ?? [];
});

export async function updateSheetValues(
  range: string,
  values: (string | number)[][],
): Promise<void> {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: getSpreadsheetId(),
    range,
    valueInputOption: "USER_ENTERED",
    requestBody: { values },
  });
}

export async function appendSheetValues(
  range: string,
  values: (string | number)[][],
): Promise<void> {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: getSpreadsheetId(),
    range,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values },
  });
}

export const listSheetTitles = cache(async (): Promise<
  { title: string; sheetId: number }[]
> => {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.get({
    spreadsheetId: getSpreadsheetId(),
    fields: "sheets.properties",
  });

  return (
    response.data.sheets
      ?.map((sheet) => ({
        title: sheet.properties?.title ?? "",
        sheetId: sheet.properties?.sheetId ?? 0,
      }))
      .filter((sheet) => sheet.title) ?? []
  );
});

/** Read-only: main registration workbook tab. */
export const getRegistrationStudents = cache(async (): Promise<RegistrationStudent[]> => {
  const values = await getSheetValues(`'${SHEET_TABS.registration}'`);
  return rowsToObjects(values).map((raw) => ({
    name: pick(raw, ["Name", "Full Name", "Student Name"]),
    phone: pick(raw, ["Phone", "Phone Number", "Mobile"]),
    email: pick(raw, ["Email", "E-mail"]),
    round: pick(raw, ["Round", "Intake"]),
    course: pick(raw, ["Course", "Track", "Program"]),
    track: pick(raw, ["Track"]),
    year: pick(raw, ["Year"]),
    raw,
  }));
});

/** Read-only: imported project grades matched later by Name/Phone. */
export const getProjectGrades = cache(async (): Promise<ProjectGradeRecord[]> => {
  const values = await getSheetValues(`'${SHEET_TABS.projectGrades}'`);
  return rowsToObjects(values).map((raw) => ({
    name: pick(raw, ["Name", "Full Name", "Student Name"]),
    phone: pick(raw, ["Phone", "Phone Number", "Mobile"]),
    projectGrade: Number(pick(raw, ["Project Grade", "Grade", "Score"]) || 0),
  }));
});

export function matchProjectGrade(
  student: { name: string; phone: string },
  grades: ProjectGradeRecord[],
): number {
  const name = student.name.trim().toLowerCase();
  const phone = student.phone.replace(/\D/g, "");
  const match = grades.find((grade) => {
    const samePhone = phone && grade.phone.replace(/\D/g, "") === phone;
    const sameName = name && grade.name.trim().toLowerCase() === name;
    return samePhone || (sameName && (!phone || !grade.phone));
  });
  return match?.projectGrade ?? 0;
}

export const getSystemSettings = cache(async (): Promise<SystemSettings> => {
  try {
    const values = await getSheetValues(`'${SHEET_TABS.settings}'!A1:B20`);
    const map = Object.fromEntries(
      values
        .slice(1)
        .map((row) => [String(row[0] ?? "").trim(), String(row[1] ?? "").trim()]),
    );

    return {
      attendancePoints: Number(map.attendancePoints) || DEFAULT_SETTINGS.attendancePoints,
      bonusMultiplier: Number(map.bonusMultiplier) || DEFAULT_SETTINGS.bonusMultiplier,
      tasksPerCourse: Number(map.tasksPerCourse) || DEFAULT_SETTINGS.tasksPerCourse,
      disqualifyAfterAbsences:
        Number(map.disqualifyAfterAbsences) || DEFAULT_SETTINGS.disqualifyAfterAbsences,
      disqualifyAfterMissedTasks:
        Number(map.disqualifyAfterMissedTasks) ||
        DEFAULT_SETTINGS.disqualifyAfterMissedTasks,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
});

export async function saveSystemSettings(settings: SystemSettings): Promise<void> {
  await updateSheetValues(`'${SHEET_TABS.settings}'!A1:B6`, [
    ["Key", "Value"],
    ["attendancePoints", settings.attendancePoints],
    ["bonusMultiplier", settings.bonusMultiplier],
    ["tasksPerCourse", settings.tasksPerCourse],
    ["disqualifyAfterAbsences", settings.disqualifyAfterAbsences],
    ["disqualifyAfterMissedTasks", settings.disqualifyAfterMissedTasks],
  ]);
}

export function buildCourseHeaders(days: string[], taskCount: number): string[] {
  return [
    ...COURSE_FIXED_HEADERS.identity,
    ...days.map((day) => `Attendance ${day}`),
    ...Array.from({ length: taskCount }, (_, index) => `Task ${index + 1}`),
    ...COURSE_FIXED_HEADERS.trailing,
  ];
}

export function parseCourseMeta(
  title: string,
  sheetId: number,
  headers: string[],
): CourseSheetMeta {
  const days = headers
    .filter((header) => header.startsWith("Attendance "))
    .map((header) => header.replace("Attendance ", ""));
  const taskCount = headers.filter((header) => /^Task \d+$/.test(header)).length;
  return { title, sheetId, days, taskCount };
}

/** Creates a dedicated read/write tab for a course/round. */
export async function createCourseSheet(
  title: string,
  days: string[],
  taskCount: number,
): Promise<void> {
  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });

  await updateSheetValues(`'${title}'!A1`, [buildCourseHeaders(days, taskCount)]);
}

export async function addCourseDay(title: string, day: string): Promise<void> {
  const headers = (await getSheetValues(`'${title}'!A1:ZZ1`))[0] ?? [];
  if (headers.includes(`Attendance ${day}`)) return;

  const sheetId = await getSheetIdByTitle(title);
  if (sheetId == null) {
    throw new Error(`Course sheet "${title}" was not found.`);
  }

  const firstTaskIndex = headers.findIndex((header) => /^Task \d+$/.test(header));
  const insertAt = firstTaskIndex === -1 ? headers.length : firstTaskIndex;
  const nextHeaders = [...headers];
  nextHeaders.splice(insertAt, 0, `Attendance ${day}`);

  const sheets = getSheetsClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: getSpreadsheetId(),
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId,
              dimension: "COLUMNS",
              startIndex: insertAt,
              endIndex: insertAt + 1,
            },
            inheritFromBefore: true,
          },
        },
      ],
    },
  });

  await updateSheetValues(`'${title}'!A1:ZZ1`, [nextHeaders]);
}

async function getSheetIdByTitle(title: string): Promise<number | null> {
  const sheets = await listSheetTitles();
  return sheets.find((sheet) => sheet.title === title)?.sheetId ?? null;
}
