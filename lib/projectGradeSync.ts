import { normalizeEgyptianPhone } from "@/lib/validators";

/**
 * Smart parser for the external Project grade sheet ("Evaluation Form" tab).
 * Pure functions only — no Sheets API calls, fully unit-tested.
 */

export type GradeEntry = { phone: string; grade: string };

export type GradeMapResult = {
  /** Normalized phone -> Total grade. Later duplicates overwrite earlier. */
  map: Map<string, string>;
  /** Ordered unique entries (for the unmatched report). */
  entries: GradeEntry[];
  /** Rows dropped by the phone/numeric rules (headers, teams, blanks). */
  skipped: number;
};

/** Extracts a spreadsheet ID from a pasted URL or a raw ID. */
export function extractSpreadsheetId(urlOrId: string): string {
  const input = String(urlOrId ?? "").trim();
  if (input === "") throw new Error("Invalid Google Sheet URL");
  const fromUrl = input.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (fromUrl) return fromUrl[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(input)) return input;
  throw new Error("Invalid Google Sheet URL");
}

/** Digits-only normalization shared by both sides of the match. */
export function normalizeSyncPhone(raw: unknown): string {
  return normalizeEgyptianPhone(String(raw ?? ""));
}

/** Loose Egyptian mobile rule for messy external data: 11-digit 01… */
export function isSyncablePhone(normalized: string): boolean {
  return /^01\d{9}$/.test(normalized);
}

/** True when a Total cell holds a usable numeric grade. */
function isUsableGrade(raw: unknown): boolean {
  const text = String(raw ?? "").trim();
  if (text === "") return false;
  return Number.isFinite(Number(text));
}

/**
 * Builds the phone->grade map from `'Evaluation Form'!A:M` rows.
 * Column B (index 1) = phone, Column M (index 12) = Total grade.
 * Team sub-headers, empty rows, and invalid entries are skipped.
 */
export function buildGradeMap(externalRows: (string | number | boolean | null | undefined)[][]): GradeMapResult {
  const map = new Map<string, string>();
  let skipped = 0;

  for (const row of externalRows) {
    if (!row || row.length === 0) {
      skipped += 1;
      continue;
    }
    const phone = normalizeSyncPhone(row[1] ?? "");
    const gradeRaw = row.length > 12 ? row[12] : "";
    if (!isSyncablePhone(phone) || !isUsableGrade(gradeRaw)) {
      skipped += 1;
      continue;
    }
    map.set(phone, String(gradeRaw).trim());
  }

  return {
    map,
    entries: [...map].map(([phone, grade]) => ({ phone, grade })),
    skipped,
  };
}
