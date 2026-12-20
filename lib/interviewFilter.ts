import { parseSheetDate } from "@/lib/dates";

export type InterviewFilterValues = {
  /** Single value behaves exactly as before; arrays OR-match within the dimension. */
  course: string | string[];
  university: string | string[];
  faculty: string | string[];
  startDate: string;
  endDate: string;
};

export type InterviewFilterableStudent = {
  course: string;
  university: string;
  faculty: string;
  timestamp: string;
};

function isWildcard(value: string, loweredAll: string[]): boolean {
  const lowered = value.trim().toLowerCase();
  return lowered === "all" || loweredAll.includes(lowered);
}

function isActiveFilter(value: string | string[], allVariants: string[]): boolean {
  const values = (Array.isArray(value) ? value : [value])
    .map((v) => v.trim())
    .filter((v) => v !== "");
  if (values.length === 0) return false;
  const loweredAll = allVariants.map((v) => v.toLowerCase());
  // Active unless every selected value is an "All" wildcard.
  return values.some((v) => !isWildcard(v, loweredAll));
}

/** Active (non-wildcard) selections, preserving order. */
function activeSelections(value: string | string[], allVariants: string[]): string[] {
  const loweredAll = allVariants.map((v) => v.toLowerCase());
  return (Array.isArray(value) ? value : [value])
    .map((v) => v.trim())
    .filter((v) => v !== "" && !isWildcard(v, loweredAll));
}

function fuzzyMatch(a: string, b: string): boolean {
  const sa = a.trim().toLowerCase();
  const sb = b.trim().toLowerCase();
  if (!sa || !sb) return false;
  return sa.includes(sb) || sb.includes(sa);
}

function facultyMatches(filter: string, faculty: string): boolean {
  const sf = filter.trim().toLowerCase();
  const sfVal = faculty.trim().toLowerCase();
  if (!sf || !sfVal) return false;

  if (sfVal.includes(sf) || sf.includes(sfVal)) return true;

  // Aliases
  if ((sf.includes("law") || sf.includes("حقوق")) && (sfVal.includes("law") || sfVal.includes("حقوق"))) return true;
  if ((sf.includes("engineering") || sf.includes("هندسة")) && (sfVal.includes("engineering") || sfVal.includes("هندسة"))) return true;
  if ((sf.includes("commerce") || sf.includes("تجارة")) && (sfVal.includes("commerce") || sfVal.includes("تجارة"))) return true;
  if ((sf.includes("science") || sf.includes("علوم")) && (sfVal.includes("science") || sfVal.includes("علوم"))) return true;
  if ((sf.includes("arts") || sf.includes("اداب") || sf.includes("آداب")) && (sfVal.includes("arts") || sfVal.includes("اداب") || sfVal.includes("آداب"))) return true;
  if ((sf.includes("computer") || sf.includes("حاسبات")) && (sfVal.includes("computer") || sfVal.includes("حاسبات"))) return true;

  return false;
}

/**
 * Shared interview filter predicate. Used by both the allocator UI and the
 * server-side scope check so instructors see exactly the rows they are
 * authorized for. Semantics mirror the Rule Builder: empty/"All" values are
 * wildcards, text matches are fuzzy, unparseable timestamps pass through.
 * Array selections OR-match within their dimension (AND across dimensions).
 */
export function matchesInterviewFilters(
  student: InterviewFilterableStudent,
  filters: InterviewFilterValues,
): boolean {
  if (isActiveFilter(filters.course, ["All Courses"])) {
    const picks = activeSelections(filters.course, ["All Courses"]);
    if (!picks.some((c) => fuzzyMatch(student.course, c))) return false;
  }

  if (isActiveFilter(filters.university, ["All Universities"])) {
    const picks = activeSelections(filters.university, ["All Universities"]);
    if (!picks.some((u) => fuzzyMatch(student.university, u))) return false;
  }

  if (isActiveFilter(filters.faculty, ["All Faculties"])) {
    const picks = activeSelections(filters.faculty, ["All Faculties"]);
    if (!picks.some((f) => facultyMatches(f, student.faculty))) return false;
  }

  if (filters.startDate || filters.endDate) {
    const date = parseSheetDate(student.timestamp);
    if (!date) return true;

    if (filters.startDate) {
      const start = parseSheetDate(filters.startDate);
      if (start && date < start) return false;
    }
    if (filters.endDate) {
      const end = parseSheetDate(filters.endDate);
      if (end) {
        end.setHours(23, 59, 59, 999);
        if (date > end) return false;
      }
    }
  }

  return true;
}
