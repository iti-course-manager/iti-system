"use server";

import { allocateToRound, readRegistrationHeaders, readMainRegistrationSheet, getAuthClient, getColumnLetter, invalidateTabCache, invalidateTabsCache, invalidateRegistrationHeadersCache, isSystemTab, syncSheetTabToDb } from "@/lib/googleSheets";
import { enqueueBatchJob } from "@/lib/sheetsWriteQueue";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { createInterviewAssignment, deleteInterviewAssignment, getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { createNotificationsForUsers } from "@/lib/notificationFeedStore";
import { buildQuizMap, extractQuizSheetId } from "@/lib/quizGradeSync";
import { normalizeSyncPhone } from "@/lib/projectGradeSync";
import { asSheetText } from "@/lib/validators";
import { rowIdentityMatches } from "@/lib/rowIdentity";
import { checkAllocatable, findRegistrationColumns, type AllocationReport } from "@/lib/roundMembership";
import { evaluateEligibility, type EligibilityPolicy } from "@/lib/eligibility";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import { courseConfigKey, isInterviewRequired, type CourseConfig } from "@/lib/courseConfig";
import { getSiteSettings } from "@/lib/siteSettingsStore";
import { sendNotification, type NotificationDispatchInput } from "@/lib/notifications/dispatch";
import { revalidatePath, revalidateTag } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { normalizeNoShowStatus } from "@/lib/noShowStatus";

const PYTHON_LVL1_NAME = "Introduction to Programming Using Python (Level 1)";

/** Default eligibility policy used for advisory checks (non-restrictive on diverse Egyptian faculty names). */
const DEFAULT_ELIGIBILITY_POLICY: EligibilityPolicy = {
  allowedColleges: [],
  allowedUniversities: [],
  allowedAcademicYears: [],
  minAge: 15,
  maxAge: 65,
};

/**
 * Effective eligibility policy for a course: per-course admission settings
 * (Courses.AdmissionJSON) override the defaults; site-wide default ages
 * apply when a course does not set its own. Advisory/warning semantics are
 * preserved by callers — this never blocks Google-Form ingestion and never
 * dedupes by National ID.
 */
async function eligibilityPolicyForCourse(
  courseRaw: string,
  prefetchedConfigs?: CourseConfig[],
): Promise<EligibilityPolicy> {
  const policy: EligibilityPolicy = { ...DEFAULT_ELIGIBILITY_POLICY };
  try {
    const site = await getSiteSettings();
    if (site.defaultMinAge !== null) policy.minAge = site.defaultMinAge;
    if (site.defaultMaxAge !== null) policy.maxAge = site.defaultMaxAge;
  } catch {}
  try {
    const configs = prefetchedConfigs ?? (await getAllCourseConfigs());
    const key = courseConfigKey(courseRaw);
    const config = configs.find((c) => courseConfigKey(c.course) === key);
    const admission = config?.admission;
    if (admission) {
      policy.allowedColleges = admission.allowedFaculties;
      policy.allowedUniversities = admission.allowedUniversities;
      policy.allowedAcademicYears = admission.allowedAcademicYears;
      if (admission.minAge !== null) policy.minAge = admission.minAge;
      if (admission.maxAge !== null) policy.maxAge = admission.maxAge;
    }
  } catch {}
  return policy;
}

const LOCALE_HEADER = ["language", "locale", "preferred language"];

/**
 * Reads the applicant fields needed for eligibility from a registration row,
 * resolving columns by header name with positional fallbacks. Never throws:
 * missing columns yield empty/NaN values so the caller can decide whether to
 * treat the applicant as flagged or skip the check.
 */
async function readApplicantEligibilityFields(
  sheets: SheetsClient,
  spreadsheetId: string,
  rowNumber: number,
): Promise<{
  nationalId: string;
  university: string;
  college: string;
  course: string;
  academicYear: number | null;
  name: string;
  email: string;
  phone: string;
  locale: string;
}> {
  const headers = await readRegistrationHeaders(spreadsheetId);
  const lower = headers.map((h) => String(h || "").toLowerCase().trim());
  const findIdx = (pred: (h: string) => boolean) => lower.findIndex(pred);

  const nationalIdCol = findIdx((h) => h === "id" || h.includes("national"));
  const universityCol = findIdx((h) => h.includes("universit"));
  const collegeCol = findIdx((h) => h.includes("faculty") || h.includes("college"));
  const courseCol = findIdx((h) => h.includes("course"));
  const yearCol = findIdx(
    (h) => h.includes("academic") || (h.includes("year") && !h.includes("grad") && !h.includes("birth")),
  );
  const nameCol = findIdx((h) => h.includes("name"));
  const emailCol = findIdx((h) => h.includes("email") || h.includes("e-mail"));
  const phoneCol = findIdx((h) => h.includes("phone") || h.includes("mobile"));
  const localeCol = findIdx((h) => LOCALE_HEADER.includes(h));

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'Form_Responses_1'!A${rowNumber}:ZZ${rowNumber}`,
  });
  const row = res.data.values?.[0] || [];
  const cell = (idx: number) => (idx !== -1 ? String(row[idx] || "") : "");

  let academicYear: number | null = null;
  if (yearCol !== -1) {
    const rawYear = String(row[yearCol] || "").trim();
    if (rawYear) {
      const n = Number(rawYear);
      academicYear = Number.isFinite(n) ? n : null;
    }
  }

  return {
    nationalId: cell(nationalIdCol),
    university: cell(universityCol) !== "" ? cell(universityCol) : cell(6),
    college: cell(collegeCol) !== "" ? cell(collegeCol) : cell(7),
    course: cell(courseCol) !== "" ? cell(courseCol) : cell(9),
    academicYear,
    name: cell(nameCol) !== "" ? cell(nameCol) : cell(3) || cell(2) || "",
    email: cell(emailCol),
    phone: cell(phoneCol) !== "" ? cell(phoneCol) : cell(5),
    locale: cell(localeCol) || "en",
  };
}

/**
 * Maps an interview status to the notification kind that should be sent to the
 * applicant when that status is written.
 */
function notificationKindForStatus(status: string): NotificationDispatchInput["kind"] | null {
  const s = String(status || "").trim();
  switch (s) {
    case "Pass":
    case "Approved":
      return "acceptance";
    case "Reject":
    case "Rejected":
      return "rejection";
    case "Scheduled":
    case "Waitlist":
    default:
      return null;
  }
}

/**
 * Sends an interview decision notification to the applicant. Failures are
 * swallowed so a notification problem never blocks the status write.
 */
async function notifyInterviewDecision(input: {
  sheets: SheetsClient;
  spreadsheetId: string;
  rowNumber: number;
  status: string;
  actorEmail: string;
  locale: string;
}): Promise<void> {
  const kind = notificationKindForStatus(input.status);
  if (!kind) return;
  try {
    const fields = await readApplicantEligibilityFields(
      input.sheets,
      input.spreadsheetId,
      input.rowNumber,
    );
    if (!fields.email && !fields.phone) return;
    const channel = fields.email ? "email" : "whatsapp";
    const to = fields.email || fields.phone;
    await sendNotification({
      channel,
      kind,
      locale: (fields.locale || input.locale) === "ar" ? "ar" : "en",
      to,
      data: {
        name: fields.name || "Applicant",
        course: fields.course || undefined,
        date: undefined,
        round: undefined,
        location: undefined,
        notes: undefined,
      },
    });
  } catch {
    // Notification is best-effort; never block the status update.
  }
}

async function resolveInterviewColumn(spreadsheetId: string, sheets?: Awaited<ReturnType<typeof getAuthClient>>): Promise<number> {
  const headers = await readRegistrationHeaders(spreadsheetId);
  let colIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "interview");

  if (colIndex !== -1) return colIndex;

  // The Interview column doesn't exist yet; append it to the sheet.
  colIndex = headers.length;
  const colLetter = getColumnLetter(colIndex);
  await sheets!.spreadsheets.values.update({
    spreadsheetId,
    range: `'Form_Responses_1'!${colLetter}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["Interview"]] },
  });
  invalidateRegistrationHeadersCache(spreadsheetId, "Form_Responses_1");
  return colIndex;
}

const INTERVIEW_STATUSES = ["Pass", "Waitlist", "Reject"] as const;

type SheetsClient = Awaited<ReturnType<typeof getAuthClient>>;

/**
 * Verifies that an instructor is allowed to touch a specific applicant row:
 * the row must match at least one of their own assignments. Positions mirror
 * the allocator row mapping (timestamp=row[0], university=row[6],
 * faculty=row[7], course=row[9]) so the check agrees with what they see.
 */
async function instructorCanTouchRow(
  email: string,
  rowNumber: number,
  sheets: SheetsClient,
): Promise<boolean> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) return false;

  const mine = getAssignmentsForInstructor(await getInterviewAssignments(), email);
  if (mine.length === 0) return false;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'Form_Responses_1'!A${rowNumber}:ZZ${rowNumber}`,
  });
  const row = res.data.values?.[0] || [];

  const student = {
    course: normalizeCourseName(String(row[9] || "")) || "",
    university: String(row[6] || "").trim(),
    faculty: String(row[7] || "").trim(),
    timestamp: String(row[0] || ""),
  };

  return mine.some((a) =>
    matchesInterviewFilters(student, {
      course: a.course,
      university: a.universities,
      faculty: a.faculties,
      startDate: a.startDate,
      endDate: a.endDate,
    }),
  );
}

export async function updateInterviewStatusAction(rowNumber: number, status: string, expected?: { phone?: string; name?: string }) {
  try {
    const normalizedStatus = normalizeNoShowStatus(status);
    const session = await getServerSession(authOptions);
    if (!session) return { success: false, error: "Unauthorized" };

    const role = session.user.role;
    const isAdmin = ['admin', 'system_admin'].includes(role);

    if (!isAdmin) {
      if (role !== "instructor") return { success: false, error: "Unauthorized" };
      if (!INTERVIEW_STATUSES.includes(normalizedStatus as (typeof INTERVIEW_STATUSES)[number])) {
        return { success: false, error: "Invalid status" };
      }
    }

    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      return { success: false, error: "Invalid applicant row number" };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
    const sheets = await getAuthClient();

    if (!isAdmin) {
      const allowed = await instructorCanTouchRow(session.user.email || "", rowNumber, sheets);
      if (!allowed) return { success: false, error: "Unauthorized" };
    }

    // Advisory eligibility check: never silently flip an explicit Pass to Reject/Waitlist.
    let eligibilityWarning: string | undefined;
    let applicantLocale = "en";
    const targetApproves = normalizedStatus === "Pass" || normalizedStatus === "Approved";
    if (targetApproves) {
      try {
        const fields = await readApplicantEligibilityFields(sheets, spreadsheetId, rowNumber);
        applicantLocale = fields.locale === "ar" ? "ar" : "en";
        const referenceDate = new Date().toISOString().slice(0, 10);
        const eligibility = evaluateEligibility(
          {
            nationalId: fields.nationalId,
            college: fields.college,
            university: fields.university,
            academicYear: fields.academicYear,
            referenceDate,
          },
          await eligibilityPolicyForCourse(fields.course),
        );
        if (eligibility.reasons.length > 0) {
          eligibilityWarning = eligibility.reasons.join(", ");
        }
      } catch {
        // Leave the requested status untouched if eligibility can't be evaluated.
      }
    }

    if (expected && (expected.phone || expected.name)) {
      const row = (await sheets.spreadsheets.values.get({ spreadsheetId, range: `'Form_Responses_1'!A${rowNumber}:ZZ${rowNumber}`, valueRenderOption: "FORMATTED_VALUE" }).then(r => (r.data.values || [])[0] || []).catch(() => [])) as unknown[];
      if (!rowIdentityMatches(row, expected, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })) {
        return { success: false, error: "Row changed (different applicant). Refresh and try again." };
      }
    }

        const statusColIndex = await resolveInterviewColumn(spreadsheetId, sheets);
    const colLetter = getColumnLetter(statusColIndex);

    // Write directly to the target cell — no full-sheet scan required.
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'Form_Responses_1'!${colLetter}${rowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[asSheetText(status)]] },
    });

    // Best-effort applicant notification; never blocks the status write.
    void notifyInterviewDecision({
      sheets,
      spreadsheetId,
      rowNumber,
      status,
      actorEmail: session.user.email || "",
      locale: applicantLocale,
    });

    revalidatePath("/interviews");
    invalidateTabCache("Form_Responses_1");
    await syncSheetTabToDb("Form_Responses_1").catch((e) =>
      console.error("Failed to mirror registration to DB after status update:", e),
    );
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "interview-status",
        round: "",
        detail: `Set interview status row ${rowNumber} -> ${normalizedStatus}`,
      });
    } catch {}
    return { success: true, ...(eligibilityWarning ? { warning: eligibilityWarning } : {}) };
  } catch (error: unknown) {
    console.error("Failed to update status:", error);
    return { success: false, error: "Failed to update status" };
  }
}

async function syncEmptyInterviewStatuses(spreadsheetId: string) {
  try {
    const sheets = await getAuthClient();
    const headers = await readRegistrationHeaders(spreadsheetId);
    const courseColIndex = headers.findIndex((h) => String(h).toLowerCase().includes("course"));
    const interviewColIndex = await resolveInterviewColumn(spreadsheetId, sheets);

    if (courseColIndex === -1) {
      return { success: false, error: "Missing Course column", synced: 0 };
    }

    const rows = await readMainRegistrationSheet(spreadsheetId);
    // Loud empty-source guard: a throttled/failed read must never masquerade
    // as a successful no-op sync ("Synced 0").
    if (rows.length === 0) {
      return { success: false, error: "Could not read applications — please retry." };
    }

    const colLetter = getColumnLetter(interviewColIndex);
    const updates: { range: string; values: string[][] }[] = [];

    // readMainRegistrationSheet starts at A2, so row j maps to sheet row j + 2.
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      const currentStatus = row.length > interviewColIndex ? row[interviewColIndex] : undefined;

      if (currentStatus !== undefined && currentStatus !== null && currentStatus.toString().trim() !== "") {
        continue;
      }

      const course = String(row[courseColIndex] || "");
      const isPython1 = normalizeCourseName(course) === PYTHON_LVL1_NAME;
      const newStatus = isPython1 ? "Pass" : "Waitlist";

      updates.push({
        range: `'Form_Responses_1'!${colLetter}${j + 2}`,
        values: [[newStatus]],
      });
    }

    if (updates.length === 0) {
      return { success: true, jobId: null as string | null, total: 0 };
    }

    const { jobId, total } = enqueueBatchJob({
      label: `Sync empty statuses (${updates.length} rows)`,
      spreadsheetId,
      entries: updates,
      createdBy: "system",
      invalidateTabs: ["Form_Responses_1"],
    });

    try { await logActivity({ actor: "system", action: "system-change", round: "", detail: `Interview status sync enqueued (${updates.length} rows)` }); } catch {}
    return { success: true, jobId, total };
  } catch (error: unknown) {
    console.error("Failed to sync interview statuses:", error);
    return { success: false, error: "Failed to sync statuses" };
  }
}

export async function syncInterviewStatusesAction() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

    const result = await syncEmptyInterviewStatuses(spreadsheetId);
    if (!result.success) {
      return { success: false, error: result.error || "Failed to sync statuses" };
    }

    // Nothing to fill — no job needed.
    if (!result.jobId) {
      return { success: true, jobId: null as string | null, total: 0 };
    }

    return { success: true, jobId: result.jobId, total: result.total };
  } catch (error: unknown) {
    console.error("Failed to sync interview statuses:", error);
    return { success: false, error: "Failed to sync statuses" };
  }
}

/**
 * P5 ALLOCATION HARDENING. system_admin only. NEVER trusts client data:
 * re-reads Form_Responses_1 server-side per row; verifies the row still
 * exists, Interview ∈ {Approved, Pass}, and Round is empty; only then
 * appends + writes Round. Payload `originalRow` is IGNORED. Returns a
 * batch report: allocated count + per-row failures. Writes go through the
 * serialized write queue; caches invalidated; ActivityLog + SSE emitted.
 */
export async function allocateToRoundAction(roundName: string, payload: { originalRow?: (string | number | boolean)[], rowNumber: number; phone?: string; name?: string }[]) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "system_admin") {
      return { success: false, error: "Unauthorized" };
    }
    const cleanRoundName = String(roundName || "").trim();
    if (!cleanRoundName) {
      return { success: false, error: "Round name is empty" };
    }
    if (/[[\]:*?/\\'!]/.test(cleanRoundName)) {
      return { success: false, error: "Round name contains invalid characters" };
    }
    if (/^[=+\-@]/.test(cleanRoundName)) {
      return { success: false, error: "Round name cannot start with =, +, -, or @" };
    }
    if (isSystemTab(cleanRoundName)) {
      return { success: false, error: "Cannot allocate applicants into a system tab" };
    }
    const { getFinalizedRounds } = await import("@/lib/finalizedRounds");
    const { isRoundFinalized } = await import("@/lib/finalized");
    if (isRoundFinalized(await getFinalizedRounds(), cleanRoundName)) {
      return { success: false, error: `Round "${cleanRoundName}" is finalized and read-only` };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

    const globalForAlloc = globalThis as unknown as {
      itiRoundAllocationLocks?: Set<string>;
    };
    if (!globalForAlloc.itiRoundAllocationLocks) {
      globalForAlloc.itiRoundAllocationLocks = new Set();
    }
    const allocLocks = globalForAlloc.itiRoundAllocationLocks;
    if (allocLocks.has(cleanRoundName)) {
      return { success: false, error: `Allocation for "${cleanRoundName}" is already in progress. Please wait.` };
    }
    allocLocks.add(cleanRoundName);

    try {
    invalidateTabCache("Form_Responses_1");
    // Server-side source of truth — read the master sheet ONCE, re-read per row.
    const headers = await readRegistrationHeaders(spreadsheetId);
    const mainRows = await readMainRegistrationSheet(spreadsheetId); // excludes header; sheet row = j + 2
    const cols = findRegistrationColumns(headers);
    if (mainRows.length === 0) {
      return { success: false, error: "Could not read applications — please retry." };
    }

    // Course interview policy: an explicit Courses row with InterviewRequired =
    // FALSE auto-accepts (empty Interview treated as Approved). Explicit
    // Reject/Waitlist verdicts still block.
    const headerLower = headers.map((h) => String(h || "").toLowerCase().trim());
    const courseColIdx = headerLower.findIndex((h) => h.includes("course"));
    const courseConfigs = await getAllCourseConfigs().catch(() => []);

    // Ensure the Round column exists (create header if missing).
    let roundColIndex = cols.roundIdx;
    if (roundColIndex === -1) {
      roundColIndex = headers.length;
      const sheets = await getAuthClient();
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'Form_Responses_1'!${getColumnLetter(roundColIndex)}1`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [["Round"]] },
      });
      invalidateRegistrationHeadersCache(spreadsheetId, "Form_Responses_1");
    }
    const roundColLetter = getColumnLetter(roundColIndex);

    const report: AllocationReport = { allocated: 0, failed: [] };
    const seen = new Set<number>();
    const valid: { rowNumber: number; regRow: (string | number | boolean)[]; autoAccepted: boolean }[] = [];

    for (const item of payload ?? []) {
      const rn = Number(item?.rowNumber);
      if (!Number.isInteger(rn) || rn < 2) {
        report.failed.push({ rowNumber: Number.isFinite(rn) ? rn : -1, error: "Invalid row number" });
        continue;
      }
      if (seen.has(rn)) {
        report.failed.push({ rowNumber: rn, error: "Duplicate row in request" });
        continue;
      }
      seen.add(rn);

      // Re-read THIS row server-side; ignore any client-sent originalRow.
      const regRow = mainRows[rn - 2];
      if (!regRow) {
        report.failed.push({ rowNumber: rn, error: "Row not found on Form_Responses_1" });
        continue;
      }
      if (item && (item.phone || item.name)) {
        if (!rowIdentityMatches(regRow as unknown[], item, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })) {
          report.failed.push({ rowNumber: rn, error: "Row changed (different applicant). Refresh and try again." });
          continue;
        }
      }
      const interview = cols.interviewIdx !== -1 ? regRow[cols.interviewIdx] : "";
      const roundCell = roundColIndex !== -1 ? regRow[roundColIndex] : "";
      const rowCourse = String(regRow[courseColIdx !== -1 ? courseColIdx : 9] || "").trim();
      const autoAcceptCourse = !isInterviewRequired(courseConfigs, rowCourse);
      const autoAccepted = autoAcceptCourse && String(interview ?? "").trim() === "";
      const effectiveInterview = autoAccepted ? "Approved" : interview;
      const check = checkAllocatable({ interview: effectiveInterview, roundCell, roundName: cleanRoundName });
      if (!check.ok) {
        report.failed.push({ rowNumber: rn, error: check.error });
        continue;
      }
      // Eligibility check: faculty/college, academic year, age from National ID
      const lowerHeaders = headers.map((h) => String(h || "").toLowerCase().trim());
      const nationalIdColIdx = lowerHeaders.findIndex((h) => h === "id" || h.includes("national"));
      const universityColIdx = lowerHeaders.findIndex((h) => h.includes("universit"));
      const collegeColIdx = lowerHeaders.findIndex((h) => h.includes("faculty") || h.includes("college"));
      const yearColIdx = lowerHeaders.findIndex(
        (h) => h.includes("academic") || (h.includes("year") && !h.includes("grad") && !h.includes("birth")),
      );
      const nationalId = nationalIdColIdx !== -1 ? String(regRow[nationalIdColIdx] || "").trim() : "";
      const university = universityColIdx !== -1 ? String(regRow[universityColIdx] || "").trim() : String(regRow[6] || "").trim();
      const college = collegeColIdx !== -1 ? String(regRow[collegeColIdx] || "").trim() : String(regRow[7] || "").trim();
      const rawYear = yearColIdx !== -1 ? String(regRow[yearColIdx] || "").trim() : "";
      const parsedYear = rawYear ? Number(rawYear) : NaN;
      const academicYear = Number.isFinite(parsedYear) ? parsedYear : null;
      if (nationalId || college) {
        const eligibility = evaluateEligibility(
          {
            nationalId,
            college,
            university,
            academicYear,
            referenceDate: new Date().toISOString().slice(0, 10),
          },
          await eligibilityPolicyForCourse(rowCourse, courseConfigs),
        );
        if (eligibility.decision === "reject") {
          report.failed.push({ rowNumber: rn, error: `Not eligible: ${eligibility.reasons.join(", ")}` });
          continue;
        }
      }
      valid.push({ rowNumber: rn, regRow, autoAccepted });
    }

    if (valid.length > 0) {
      // Dedup against rows already present on the round tab (prevents duplicate rows on retry/partial failure).
      let toAppend = valid;
      try {
        invalidateTabCache(cleanRoundName);
        const { readCourseSheet } = await import("@/lib/googleSheets");
        const existingRoundRows = await readCourseSheet(spreadsheetId, `'${cleanRoundName}'!A:ZZ`);
        if (existingRoundRows.length > 1) {
          const existingPhones = new Set(
            existingRoundRows
              .slice(1)
              .map((r) => normalizeSyncPhone(String(r[5] || "")))
              .filter(Boolean),
          );
          const filtered = valid.filter((v) => {
            const p = normalizeSyncPhone(String(v.regRow[5] || ""));
            return !p || !existingPhones.has(p);
          });
          toAppend = filtered;
        }
      } catch {
        // Round tab may not exist yet; allocateToRound creates it.
      }

      if (toAppend.length > 0) {
        await allocateToRound(cleanRoundName, toAppend.map((v) => v.regRow));
      }

      const masterEntries = valid.flatMap((v) => {
        const entries: { range: string; values: string[][] }[] = [
          {
            range: `'Form_Responses_1'!${roundColLetter}${v.rowNumber}`,
            values: [[asSheetText(cleanRoundName)]],
          },
        ];
        if (v.autoAccepted && cols.interviewIdx !== -1) {
          entries.push({
            range: `'Form_Responses_1'!${getColumnLetter(cols.interviewIdx)}${v.rowNumber}`,
            values: [["Approved"]],
          });
        }
        return entries;
      });

      if (valid.length <= 100) {
        const sheets = await getAuthClient();
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId,
          requestBody: {
            valueInputOption: "RAW",
            data: masterEntries,
          },
        });
        // Direct path: refresh the DB registration copy now (queued path is
        // refreshed by the write queue on completion).
        await syncSheetTabToDb("Form_Responses_1").catch((e) =>
          console.error("Failed to mirror registration to DB after allocation:", e),
        );
      } else {
        const { jobId } = enqueueBatchJob({
          label: `Allocate ${valid.length} to ${cleanRoundName}`,
          spreadsheetId,
          entries: masterEntries,
          createdBy: session.user.email || "",
          invalidateTabs: ["Form_Responses_1"],
        });
        void jobId;
      }
      report.allocated = valid.length;

      // Send allocation notifications (best-effort, never blocks allocation)
      const lowerHeaders = headers.map((h) => String(h || "").toLowerCase().trim());
      const emailColIdx = lowerHeaders.findIndex((h) => h.includes("email") || h.includes("e-mail"));
      for (const { regRow } of valid) {
        const email = emailColIdx !== -1 ? String(regRow[emailColIdx] || "").trim() : "";
        const phone = String(regRow[5] || "").trim();
        const name = String(regRow[3] || regRow[2] || "Applicant").trim();
        const course = String(regRow[9] || "").trim();
        const to = email || phone;
        if (to) {
          void sendNotification({
            channel: email ? "email" : "whatsapp",
            kind: "round_assignment",
            locale: "en",
            to,
            data: { name, course, round: cleanRoundName },
          });
        }
      }
    }

    // Refresh any pages that depend on this data
    revalidatePath("/(dashboard)/classroom", "page");
    revalidatePath("/(dashboard)/interviews", "page");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(cleanRoundName);
    invalidateTabCache("Form_Responses_1");
    emitDashboardUpdate("allocate");
    await logActivity({
      actor: session.user.email || "",
      action: "allocate",
      round: cleanRoundName,
      detail: `${report.allocated} students allocated, ${report.failed.length} rejected${
        valid.filter((v) => v.autoAccepted).length > 0
          ? `, ${valid.filter((v) => v.autoAccepted).length} auto-accepted`
          : ""
      }`, // no PII
    });

    // Batch error report: overall success iff nothing was requested-failed
    // is not the contract — caller inspects allocated/failed per row.
    return { success: true, ...report };
    } finally {
      allocLocks.delete(cleanRoundName);
    }
  } catch (error: unknown) {
    console.error("Failed to allocate to round:", error);
    const msg = error instanceof Error ? error.message : "Failed to allocate";
    return { success: false, error: msg };
  }
}

export async function bulkUpdateInterviewStatusAction(
  status: string,
  rowNumbers: Array<number | { rowNumber: number; phone?: string; name?: string }>,
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "system_admin") {
      return { success: false, error: "Unauthorized" };
    }

    const normalizedStatus = normalizeNoShowStatus(status);
    if (!INTERVIEW_STATUSES.includes(normalizedStatus as (typeof INTERVIEW_STATUSES)[number])) {
      return { success: false, error: "Invalid status" };
    }

    const normalized = rowNumbers.map((n) => typeof n === "number" ? { rowNumber: n } : n);
    const seen = new Set<number>();
    const targets: { rowNumber: number; phone?: string; name?: string }[] = [];
    for (const item of normalized) {
      const rn = Number(item.rowNumber);
      if (!Number.isInteger(rn) || rn <= 1 || seen.has(rn)) continue;
      seen.add(rn);
      targets.push({ rowNumber: rn, phone: item.phone, name: item.name });
    }
    if (targets.length === 0) {
      return { success: false, error: "No valid rows selected" };
    }
    // Safety ceiling (raises the old 500-row cap — the queue paces any size
    // in 100-range chunks; this only guards against absurd payloads).
    if (targets.length > 5000) {
      return { success: false, error: "Too many rows selected (max 5000). Narrow the filters and retry." };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
    const sheets = await getAuthClient();

    // Stale-row guard when identity provided: verify before enqueueing writes.
    const needsCheck = targets.some((t) => t.phone || t.name);
    let mainRows: string[][] = [];
    if (needsCheck) {
      mainRows = await readMainRegistrationSheet(spreadsheetId);
    }
    const safeTargets: { rowNumber: number }[] = [];
    for (const t of targets) {
      if (needsCheck && (t.phone || t.name)) {
        const row = mainRows[t.rowNumber - 2] || [];
        if (!row.length || !rowIdentityMatches(row as unknown[], t, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })) continue; // skip stale row
      }
      safeTargets.push({ rowNumber: t.rowNumber });
    }
    if (safeTargets.length === 0) {
      return { success: false, error: "No valid rows selected (rows may have changed). Refresh and retry." };
    }

    const statusColIndex = await resolveInterviewColumn(spreadsheetId, sheets);
    const colLetter = getColumnLetter(statusColIndex);

    // Enqueue only — the worker serializes concurrent users' writes and the
    // client polls /api/sheets-jobs for progress. The worker invalidates the
    // tab cache on completion; the client refreshes then.
    const { jobId } = enqueueBatchJob({
      label: `Bulk ${status} (${safeTargets.length} rows)`,
      spreadsheetId,
      entries: safeTargets.map(({ rowNumber }) => ({
        range: `'Form_Responses_1'!${colLetter}${rowNumber}`,
        values: [[normalizedStatus]],
      })),
      createdBy: session.user.email || "",
      invalidateTabs: ["Form_Responses_1"],
    });
    await logActivity({
      actor: session.user.email || "",
      action: "interview-status",
      round: "",
      detail: `enqueued ${safeTargets.length} rows → ${status}${safeTargets.length !== targets.length ? ` (${targets.length - safeTargets.length} skipped stale)` : ""}`,
    });
    return { success: true, jobId, total: safeTargets.length };
  } catch (error: unknown) {
    console.error("Failed to bulk update statuses:", error);
    return { success: false, error: "Failed to update statuses" };
  }
}

/**
 * P4 exam engine: create a staff-authenticated exam attempt.
 * Selects questions per category, randomizes question order + answer options
 * per candidate using a seeded RNG, and writes one ExamAttempts row.
 * The signed seed is returned to the client so grading can reproduce the same
 * question set; answers/correctness never leave the server.
 */
export type QuizSyncReport = {
  success: boolean;
  error?: string;
  /** Enqueued write job (poll /api/sheets-jobs). Present on success. */
  jobId?: string;
  total?: number;
  /** Rows evaluated to Pass. */
  passed?: number;
  /** Rows evaluated to Reject. */
  rejected?: number;
  /** Valid external phones matching no master row. */
  notFound?: string[];
  /** External rows dropped as unparseable. */
  skipped?: number;
  /** Matched rows outside the instructor's assignment scope. */
  outOfScope?: number;
};

/**
 * Pulls quiz scores from an external Google Form Quiz spreadsheet
 * ("Form Responses 1" tab, col D = phone, col B = score like "15 / 20"),
 * evaluates Pass (>= 50%) vs Reject, and enqueues Interview Status writes.
 *
 * Role matrix: admins evaluate everything; instructors evaluate only rows
 * within their own assignments (shared matcher — UI and scope check can't
 * drift); coordinators are denied.
 */
export async function syncQuizGradesAction(sheetUrl: string): Promise<QuizSyncReport> {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return { success: false, error: "Unauthorized" };

    const role = session.user.role;
    const isAdmin = role === "admin" || role === "system_admin";
    if (!isAdmin && role !== "instructor") {
      return { success: false, error: "Unauthorized" };
    }

    let externalId: string;
    try {
      externalId = extractQuizSheetId(sheetUrl);
    } catch {
      return { success: false, error: "Invalid Google Sheet URL. Paste the full share link or the spreadsheet ID." };
    }

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");
    if (
      externalId === spreadsheetId ||
      (process.env.SETTINGS_SPREADSHEET_ID && externalId === process.env.SETTINGS_SPREADSHEET_ID) ||
      (process.env.COURSE_ROSTER_SHEET_ID && externalId === process.env.COURSE_ROSTER_SHEET_ID)
    ) {
      return { success: false, error: "External spreadsheet cannot be a system spreadsheet." };
    }

    // Instructor scope, resolved once up front.
    const myAssignments = !isAdmin
      ? getAssignmentsForInstructor(await getInterviewAssignments(), session.user.email || "")
      : [];
    if (!isAdmin && myAssignments.length === 0) {
      return { success: false, error: "No interview assignments — nothing in scope to evaluate." };
    }

    // Direct read (NOT a cached helper): error discrimination for 403/404
    // matters here, and this is one user-triggered read; no quota concern.
    // Real Google Form tabs use spaces; tolerate the underscored variant.
    let externalRows: string[][];
    let externalTab = "'Form Responses 1'";
    try {
      const resp = await sheets.spreadsheets.values.get({
        spreadsheetId: externalId,
        range: `${externalTab}!A:Z`,
        valueRenderOption: "FORMATTED_VALUE",
      });
      externalRows = (resp.data.values as string[][]) || [];
    } catch (error: unknown) {
      const rawCode = (error as { code?: unknown })?.code;
      const code = typeof rawCode === "string" ? Number(rawCode) : rawCode;
      const status = (error as { response?: { status?: unknown } })?.response?.status;
      const message = error instanceof Error ? error.message : String(error);
      if (code === 403 || status === 403) {
        return { success: false, error: "Error: Ensure the external sheet is shared with the system's Google API email account." };
      }
      if (code === 404 || status === 404) {
        return { success: false, error: "External spreadsheet not found. Check the pasted URL or ID." };
      }
      if (code === 400 || status === 400 || /unable to parse range/i.test(message)) {
        // Retry once against the underscored tab name before giving up.
        try {
          externalTab = "'Form_Responses_1'";
          const retry = await sheets.spreadsheets.values.get({
            spreadsheetId: externalId,
            range: `${externalTab}!A:Z`,
            valueRenderOption: "FORMATTED_VALUE",
          });
          externalRows = (retry.data.values as string[][]) || [];
        } catch {
          return { success: false, error: "Tab 'Form Responses 1' not found in the external sheet." };
        }
      } else {
        throw error;
      }
    }

    const { map, skipped } = buildQuizMap(externalRows);

    const headers = await readRegistrationHeaders(spreadsheetId);
    const phoneColIdx = headers.findIndex((h) => {
      const l = String(h || "").toLowerCase().trim();
      return l.includes("phone") || l.includes("mobile");
    });
    if (phoneColIdx === -1) {
      return { success: false, error: "Could not find Phone column in registration sheet." };
    }
    // Master rows exclude the header, so row j maps to sheet row j + 2.
    const allRows = await readMainRegistrationSheet(spreadsheetId);
    const statusColIndex = await resolveInterviewColumn(spreadsheetId, sheets);
    const colLetter = getColumnLetter(statusColIndex);

    const entries: { range: string; values: string[][] }[] = [];
    const matchedExternal = new Set<string>();
    const notFound: string[] = [];
    let passed = 0;
    let rejected = 0;
    const outOfScope = 0;

    for (let j = 0; j < allRows.length; j++) {
      const row = allRows[j];
      if (!isAdmin) {
        // Scope-filter BEFORE matching against external phones so non-admins
        // cannot probe whether out-of-scope phone numbers are registered.
        const inScope = myAssignments.some((a) =>
          matchesInterviewFilters(
            {
              course: normalizeCourseName(String(row[9] || "")) || "",
              university: String(row[6] || "").trim(),
              faculty: String(row[7] || "").trim(),
              timestamp: String(row[0] || ""),
            },
            {
              course: a.course,
              university: a.universities,
              faculty: a.faculties,
              startDate: a.startDate,
              endDate: a.endDate,
            },
          ),
        );
        if (!inScope) continue;
      }

      const phone = normalizeSyncPhone(row[phoneColIdx] ?? "");
      if (!phone) continue;
      const quiz = phone ? map.get(phone) : undefined;
      if (!quiz) continue;
      matchedExternal.add(phone);

      if (quiz.status === "Pass") passed += 1;
      else rejected += 1;
      entries.push({
        range: `'Form_Responses_1'!${colLetter}${j + 2}`,
        values: [[quiz.status]],
      });
    }

    for (const [phone] of map) {
      if (!matchedExternal.has(phone)) {
        notFound.push(
          isAdmin ? phone : phone.length > 4 ? `••••${phone.slice(-4)}` : "••••",
        );
      }
    }

    if (entries.length === 0) {
      return { success: true, passed: 0, rejected: 0, notFound, skipped, outOfScope };
    }

    // Enqueue only — the worker serializes concurrent users' writes and the
    // client polls /api/sheets-jobs for progress. The worker invalidates the
    // tab cache on completion; the client refreshes then.
    const { jobId, total } = enqueueBatchJob({
      label: `Quiz sync (${entries.length} evaluations)`,
      spreadsheetId,
      entries,
      createdBy: session.user.email || "",
      invalidateTabs: ["Form_Responses_1"],
    });

    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Quiz grade sync enqueued (${entries.length} rows)` }); } catch {}
    return { success: true, jobId, total, passed, rejected, notFound, skipped, outOfScope };
  } catch (error: unknown) {
    console.error("Failed to sync quiz grades:", error);
    return { success: false, error: "Failed to sync quiz grades" };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createInterviewAssignmentAction(input: {
  course: string;
  startDate: string;
  endDate: string;
  university: string | string[];
  faculty: string | string[];
  instructorEmails: string;
}) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }

    const course = String(input.course || "").trim();
    const startDate = String(input.startDate || "").trim();
    const endDate = String(input.endDate || "").trim();
    // Multi-select scope: arrays or legacy single strings, stored comma-joined.
    const cleanScope = (v: string | string[]) =>
      (Array.isArray(v) ? v : [v]).map((s) => String(s || "").trim()).filter(Boolean);
    const university = cleanScope(input.university ?? "");
    const faculty = cleanScope(input.faculty ?? "");

    if (!course) return { success: false, error: "Course is required" };

    const start = parseSheetDate(startDate);
    const end = parseSheetDate(endDate);
    if (!start || !end) {
      return { success: false, error: "Start and end dates must be valid DD/MM/YYYY dates" };
    }
    if (start > end) {
      return { success: false, error: "Start date must be before end date" };
    }

    const instructors = String(input.instructorEmails || "")
      .split(",")
      .map((s) => s.toLowerCase().trim())
      .filter((s) => EMAIL_RE.test(s));
    if (instructors.length === 0) {
      return { success: false, error: "At least one valid instructor email is required" };
    }

    const result = await createInterviewAssignment({
      course,
      startDate,
      endDate,
      university,
      faculty,
      instructors: [...new Set(instructors)],
      createdBy: session.user.email || "",
    });
    if (!result.success) return { success: false, error: result.error };

    try {
      await createNotificationsForUsers({
        userEmails: instructors,
        kind: "course_assigned",
        title: `Course assigned: ${course}`,
        body: [university.join(", "), faculty.join(", "), `${startDate} - ${endDate}`].filter(Boolean).join(" • ").slice(0, 220),
        href: "/interviews",
        meta: { course, startDate, endDate },
      });
    } catch (e) { console.error("course assignment notification failed:", e); }

    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Created interview assignment: ${course}` }); } catch {}
    revalidatePath("/(dashboard)/interviews", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to create interview assignment:", error);
    return { success: false, error: "Failed to create assignment" };
  }
}

export async function deleteInterviewAssignmentAction(rowNumberOrId: number | string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }
    const validId = typeof rowNumberOrId === "string" && rowNumberOrId.trim().length > 0;
    const validRow = typeof rowNumberOrId === "number" && Number.isInteger(rowNumberOrId) && rowNumberOrId > 1;
    if (!validId && !validRow) {
      return { success: false, error: "Invalid assignment" };
    }

    const result = await deleteInterviewAssignment(rowNumberOrId);
    if (!result.success) return { success: false, error: result.error };

    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Deleted interview assignment ${String(rowNumberOrId)}` }); } catch {}
    revalidatePath("/(dashboard)/interviews", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to delete interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}




