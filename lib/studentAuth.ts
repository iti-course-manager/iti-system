/**
 * Student auth (SEPARATE from staff next-auth). No student accounts are
 * created: a student proves identity against an existing registration row
 * (National ID match; phone checked when provided/on-record; legacy rows
 * without National ID fall back to phone-only). Session = short-lived,
 * HMAC-signed httpOnly cookie token scoping everything to the student's
 * National ID + phone. No PII leaves this module except to the student
 * themselves. Never logs identifiers.
 */

import { createHmac, timingSafeEqual } from "crypto";

export type StudentSession = {
  /** Digit-only National ID; "" when only phone-only legacy identity. */
  nationalId: string;
  /** Normalized phone digits. */
  phone: string;
  /** Display name from registration (shown to the student only). */
  name: string;
  /** Expiry epoch ms. */
  exp: number;
};

export function normalizeNationalId(raw: unknown): string {
  return String(raw ?? "").replace(/[^\d]/g, "");
}

export function normalizeStudentPhone(raw: unknown): string {
  const d = String(raw ?? "").trim().replace(/^'/, "").replace(/\D/g, "");
  if (d.startsWith("20") && d.length === 12) return `0${d.slice(2)}`; // +20 -> 01x
  return d;
}

// ---------- session token ----------

function b64urlEncode(s: string): string {
  return Buffer.from(s, "utf8").toString("base64url");
}
function b64urlDecode(s: string): string {
  return Buffer.from(s, "base64url").toString("utf8");
}
function hmac(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function signStudentSession(session: StudentSession, secret: string): string {
  const payload = b64urlEncode(JSON.stringify(session));
  return `${payload}.${hmac(payload, secret)}`;
}

export function verifyStudentSession(token: unknown, secret: string): StudentSession | null {
  if (typeof token !== "string" || token === "" || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || parts[0] === "" || parts[1] === "") return null;
  const [payload, sig] = parts;
  const expected = hmac(payload, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const session = JSON.parse(b64urlDecode(payload)) as StudentSession;
    if (!session || typeof session !== "object") return null;
    if (typeof session.exp !== "number" || session.exp <= Date.now()) return null;
    return {
      nationalId: normalizeNationalId(session.nationalId),
      phone: normalizeStudentPhone(session.phone),
      name: typeof session.name === "string" ? session.name : "",
      exp: session.exp,
    };
  } catch {
    return null;
  }
}

// ---------- registration matching ----------

export type RegistrationMatch = {
  name: string;
  nationalId: string;
  phone: string;
  /** Email on the registration row (OTP delivery target; "" when absent). */
  email: string;
  university: string;
  faculty: string;
  course: string;
};

function lowered(headers: string[]): string[] {
  return headers.map((h) => String(h ?? "").toLowerCase().trim());
}

export function findStudentRegistration(
  headers: string[],
  rows: string[][],
  rawNationalId: string,
  rawPhone: string,
): RegistrationMatch | null {
  const h = lowered(headers);
  const queryId = normalizeNationalId(rawNationalId);
  const queryPhone = normalizeStudentPhone(rawPhone);
  if (!queryId && !queryPhone) return null;

  const idCol = h.findIndex((x) => x === "id" || x.includes("national"));
  const phoneCol = h.findIndex((x) => x.includes("phone")) !== -1 ? h.findIndex((x) => x.includes("phone")) : 5;
  const nameCol = h.findIndex((x) => x === "name (english)") !== -1 ? h.findIndex((x) => x === "name (english)") : 3;
  const idCell = (row: string[]) => (idCol !== -1 ? normalizeNationalId(row[idCol]) : "");
  const phoneCell = (row: string[]) => normalizeStudentPhone(row[phoneCol]);
  const nameCell = (row: string[]) => String(row[nameCol] || row[2] || "Student").trim();
  const emailCol = h.findIndex((x) => x.includes("email") || x.includes("e-mail"));
  const emailCell = (row: string[]) => (emailCol !== -1 ? String(row[emailCol] || "").trim().toLowerCase() : "");

  // Prefer National ID match (rows carrying another non-empty ID never merge).
  if (queryId) {
    const idMatches = rows.filter((row) => idCell(row) === queryId);
    if (idMatches.length > 0) {
      const hasRecordedPhone = idMatches.some((row) => phoneCell(row) !== "");
      const validRows = idMatches.filter((row) => {
        const recordedPhone = phoneCell(row);
        if (hasRecordedPhone && (!recordedPhone || !queryPhone || queryPhone !== recordedPhone)) {
          return false;
        }
        return true;
      });
      if (validRows.length === 0) return null;
      const latestEmail = [...validRows].reverse().map(emailCell).find(Boolean) ?? "";
      return { ...matchRow(validRows[0]), email: latestEmail };
    }
  }

  // Phone-only fallback when NO National ID can be resolved on ANY row for this phone.
  if (queryPhone && !queryId) {
    const hasIdOnPhone = rows.some(
      (row) => phoneCell(row) === queryPhone && idCell(row) !== "",
    );
    if (hasIdOnPhone) return null;
    const validRows = rows.filter((row) => idCell(row) === "" && phoneCell(row) === queryPhone);
    if (validRows.length === 0) return null;
    const latestEmail = [...validRows].reverse().map(emailCell).find(Boolean) ?? "";
    return { ...matchRow(validRows[0]), email: latestEmail };
  }

  function matchRow(row: string[]): RegistrationMatch {
    return {
      name: nameCell(row),
      nationalId: idCell(row),
      phone: phoneCell(row),
      email: emailCell(row),
      university: String(row[6] || "").trim(),
      faculty: String(row[7] || "").trim(),
      course: String(row[9] || "").trim(),
    };
  }
  return null;
}
