import { parseSheetDate } from "@/lib/dates";

export type InterviewFilterValues = {
  course: string;
  university: string;
  faculty: string;
  startDate: string;
  endDate: string;
};

export type InterviewFilterableStudent = {
  course: string;
  university: string;
  faculty: string;
  timestamp: string;
};

function isActiveFilter(value: string, allVariants: string[]): boolean {
  if (!value) return false;
  const lowered = value.toLowerCase();
  if (lowered === "all") return false;
  return !allVariants.includes(value);
}

function fuzzyMatch(a: string, b: string): boolean {
  const sa = a.trim().toLowerCase();
  const sb = b.trim().toLowerCase();
  return sa.includes(sb) || sb.includes(sa);
}

function facultyMatches(filter: string, faculty: string): boolean {
  const sf = filter.trim().toLowerCase();
  const sfVal = faculty.trim().toLowerCase();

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
 */
export function matchesInterviewFilters(
  student: InterviewFilterableStudent,
  filters: InterviewFilterValues,
): boolean {
  if (isActiveFilter(filters.course, ["All Courses"])) {
    if (!fuzzyMatch(student.course, filters.course)) return false;
  }

  if (isActiveFilter(filters.university, ["All Universities"])) {
    if (!fuzzyMatch(student.university, filters.university)) return false;
  }

  if (isActiveFilter(filters.faculty, ["All Faculties"])) {
    if (!facultyMatches(filters.faculty, student.faculty)) return false;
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
