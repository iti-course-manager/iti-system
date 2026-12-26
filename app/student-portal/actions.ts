"use server";

/**
 * Student portal auth actions (SEPARATE from staff next-auth). Student
 * identity is verified against an existing registration row; no student
 * accounts are created. Session cookie is short-lived HMAC, httpOnly,
 * scoped to the student's own identity. Data-usage consent recorded on the
 * student's OWN registration row (auto-create `Data Usage Consent` +
 * `ConsentAt` columns; registration flow consent; no Google-Form change).
 */

import { cookies, headers as nextHeaders } from "next/headers";
import { STUDENT_COOKIE } from "@/lib/studentPortalConstants";
import { revalidatePath } from "next/cache";
import {
  readMainRegistrationSheet,
  readRegistrationHeaders,
  invalidateTabCache,
  invalidateRegistrationHeadersCache,
  getColumnLetter,
  getAuthClient,
} from "@/lib/googleSheets";
import { checkRateLimit, effectiveIpLimit, getClientIpFromHeaders } from "@/lib/rateLimit";
import { findStudentRegistration, signStudentSession, type StudentSession } from "@/lib/studentAuth";

const SESSION_MS = 4 * 60 * 60_000; // 4h

function secret(): string {
  const s = process.env.STUDENT_SESSION_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("STUDENT_SESSION_SECRET / NEXTAUTH_SECRET not configured");
  return s;
}

function findCol(headers: string[], predicate: (h: string) => boolean): number {
  return headers.map((h) => String(h ?? "").toLowerCase().trim()).findIndex(predicate);
}

export async function studentLoginAction(input: {
  nationalId?: string;
  phone?: string;
  consent?: boolean;
  locale?: string;
}): Promise<{ success: boolean; error?: string }> {
  const isAr = input.locale === "ar";
  try {
    const reqHeaders = await nextHeaders();
    const ip = getClientIpFromHeaders(reqHeaders);
    const limit = checkRateLimit(`student-login:${ip}`, effectiveIpLimit(ip, 15), 15 * 60_000);
    if (!limit.allowed) {
      return {
        success: false,
        error: isAr
          ? `محاولات كثيرة جداً. يرجى المحاولة بعد ${limit.retryAfterSeconds} ثانية.`
          : `Too many login attempts. Please try again in ${limit.retryAfterSeconds}s.`,
      };
    }
    const nationalId = String(input.nationalId || "").replace(/\D/g, "");
    const phone = String(input.phone || "").replace(/\D/g, "");
    const allowLegacy = process.env.STUDENT_PORTAL_ALLOW_LEGACY === "true";
    if (allowLegacy ? (!nationalId && !phone) : (!nationalId || !phone)) {
      return {
        success: false,
        error: isAr
          ? (allowLegacy ? "أدخل الرقم القومي أو رقم الهاتف." : "الرقم القومي ورقم الهاتف مطلوبان معاً.")
          : (allowLegacy ? "Enter your National ID or phone number." : "Both National ID and phone number are required."),
      };
    }
    const idKey = nationalId || phone;
    if (idKey) {
      const idLimit = checkRateLimit(`student-login:id:${idKey}`, 10, 15 * 60_000);
      if (!idLimit.allowed) {
        return {
          success: false,
          error: isAr
            ? `محاولات كثيرة جداً. يرجى المحاولة بعد ${idLimit.retryAfterSeconds} ثانية.`
            : `Too many login attempts. Please try again in ${idLimit.retryAfterSeconds}s.`,
        };
      }
    }

    // Data-usage consent is required at registration/portal login.
    if (input.consent !== true) {
      return {
        success: false,
        error: isAr
          ? "يجب الموافقة على استخدام البيانات للمتابعة."
          : "You must consent to data usage to continue.",
      };
    }
    const sheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!sheetId) {
      return {
        success: false,
        error: isAr ? "إعدادات البيانات غير مكتملة." : "Sheets are not configured.",
      };
    }

    const headers = await readRegistrationHeaders(sheetId);
    const regRows = await readMainRegistrationSheet(sheetId);
    const match = findStudentRegistration(headers, regRows, nationalId, phone);
    if (!match) {
      return {
        success: false,
        error: isAr
          ? "تعذر التحقق من الهوية. تأكد من الرقم القومي ورقم الهاتف."
          : "Could not verify your identity. Check your details.",
      }; // no PII echo
    }

    // Record consent on OWN registration row. Locate the row again by
    // identity (server-side; nothing trusted from the client).
    await recordDataConsent(sheetId, headers, regRows, match.nationalId, match.phone);

    const session: StudentSession = {
      nationalId: match.nationalId,
      phone: match.phone,
      name: match.name,
      exp: Date.now() + SESSION_MS,
    };
    const token = signStudentSession(session, secret());
    const store = await cookies();
    store.set(STUDENT_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/student-portal",
      maxAge: Math.floor(SESSION_MS / 1000),
    });

    revalidatePath("/student-portal");
    return { success: true };
  } catch (error) {
    console.error("Student login failed"); // no identifiers logged
    void error;
    return { success: false, error: "Login failed. Please try again." };
  }
}

export async function studentLogoutAction(): Promise<void> {
  const store = await cookies();
  store.set(STUDENT_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/student-portal",
    maxAge: 0,
  });
  revalidatePath("/student-portal");
}

async function recordDataConsent(
  spreadsheetId: string,
  headers: string[],
  regRows: string[][],
  nationalId: string,
  phone: string,
): Promise<void> {
  try {
    const idCol = findCol(headers, (h) => h === "id" || h.includes("national"));
    const phoneCol = findCol(headers, (h) => h.includes("phone")) !== -1 ? findCol(headers, (h) => h.includes("phone")) : 5;
    const wantedId = nationalId.replace(/\D/g, "");
    const wantedPhone = phone.replace(/\D/g, "");

    const matchesIdentity = (row: string[]) => {
      const rowId = idCol !== -1 ? String(row[idCol] || "").replace(/\D/g, "") : "";
      const rowPhone = String(row[phoneCol] || "").replace(/\D/g, "");
      return (wantedId && rowId && rowId === wantedId) || (wantedPhone && rowPhone && rowPhone === wantedPhone);
    };

    // find row in snapshot: prefer National ID match; fall back phone.
    let rowIndex = -1;
    if (wantedId && idCol !== -1) {
      rowIndex = regRows.findIndex((r) => String(r[idCol] || "").replace(/\D/g, "") === wantedId);
    }
    if (rowIndex === -1 && wantedPhone) {
      rowIndex = regRows.findIndex((r) => String(r[phoneCol] || "").replace(/\D/g, "") === wantedPhone);
    }
    if (rowIndex === -1) return;

    let consentCol = findCol(headers, (h) => h.includes("consent"));
    const sheets = await getAuthClient();
    let sheetRow = rowIndex + 2; // readMainRegistrationSheet excludes header; row j -> sheet row j + 2

    // Stale-row guard: re-read the target row and confirm identity before writing.
    const maxCol = Math.max(idCol, phoneCol, consentCol, 0);
    const endCol = getColumnLetter(maxCol);
    const verify = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'Form_Responses_1'!A${sheetRow}:${endCol}${sheetRow}`,
      valueRenderOption: "FORMATTED_VALUE",
    });
    const liveRow = (verify.data.values?.[0] as string[] | undefined) || [];
    if (!matchesIdentity(liveRow)) {
      // Fallback: scan fresh rows once to locate the correct row.
      const fresh = await readMainRegistrationSheet(spreadsheetId);
      let freshIndex = -1;
      if (wantedId && idCol !== -1) {
        freshIndex = fresh.findIndex((r) => String(r[idCol] || "").replace(/\D/g, "") === wantedId);
      }
      if (freshIndex === -1 && wantedPhone) {
        freshIndex = fresh.findIndex((r) => String(r[phoneCol] || "").replace(/\D/g, "") === wantedPhone);
      }
      if (freshIndex === -1) return;
      sheetRow = freshIndex + 2;
      const verify2 = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'Form_Responses_1'!A${sheetRow}:${endCol}${sheetRow}`,
        valueRenderOption: "FORMATTED_VALUE",
      });
      const liveRow2 = (verify2.data.values?.[0] as string[] | undefined) || [];
      if (!matchesIdentity(liveRow2)) return;
    }

    if (consentCol === -1) {
      consentCol = headers.length;
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `'Form_Responses_1'!${getColumnLetter(consentCol)}1`, valueInputOption: "USER_ENTERED", requestBody: { values: [["Data Usage Consent"]] },
      });
      invalidateRegistrationHeadersCache(spreadsheetId, "Form_Responses_1");
    }
    await sheets.spreadsheets.values.update({
      spreadsheetId, range: `'Form_Responses_1'!${getColumnLetter(consentCol)}${sheetRow}`, valueInputOption: "USER_ENTERED", requestBody: { values: [["Yes"]] },
    });
    invalidateTabCache("Form_Responses_1");
    // Keep the DB registration copy current (best-effort).
    const { syncSheetTabToDb } = await import("@/lib/googleSheets");
    await syncSheetTabToDb("Form_Responses_1").catch(() => undefined);
  } catch {
    // Consent recording must never block login; the checkbox itself was given.
  }
}

