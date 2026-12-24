import { normalizeSyncPhone } from "@/lib/projectGradeSync";

/**
 * Quiz-score parser for the external Google Form Quiz sheet
 * ("Form Responses 1" tab). Pure functions only — no Sheets API calls,
 * fully unit-tested.
 *
 * Google Forms renders quiz scores as strings like "15 / 20".
 */

export type QuizResult = { score: number; max: number };

export type QuizEntry = { phone: string; result: QuizResult; status: "Pass" | "Reject" };

export type QuizMapResult = {
  /** Normalized phone -> evaluated entry. Later duplicates overwrite earlier. */
  map: Map<string, QuizEntry>;
  /** Ordered unique entries (for the unmatched report). */
  entries: QuizEntry[];
  /** Rows dropped by the phone/score rules (headers, blanks, garbage). */
  skipped: number;
};

/** Loose Egyptian mobile rule for messy external data: 11-digit 01… */
function isSyncablePhone(normalized: string): boolean {
  return /^01\d{9}$/.test(normalized);
}

/**
 * Parses a quiz cell into { score, max }. Accepts "15 / 20" strings
 * (split on " / ") and bare numeric cells. Returns null when the cell
 * holds no evaluable score — the caller must leave such rows untouched.
 */
export function parseQuizScore(raw: unknown): QuizResult | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    // Bare number with no max: not evaluable against a 50% bar.
    return null;
  }
  const text = String(raw).trim();
  if (text === "") return null;
  // Bare numeric string, same story: no max to compare against.
  if (!text.includes("/")) return null;
  const parts = text.split("/");
  if (parts.length !== 2) return null;
  const rawScore = parts[0].trim();
  const rawMax = parts[1].trim();
  if (!rawScore || !rawMax) return null;
  const score = Number(rawScore);
  const max = Number(rawMax);
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0) return null;
  return { score, max };
}

/** "Pass" at exactly 50% and above, else "Reject". */
export function evaluateQuiz(result: QuizResult): "Pass" | "Reject" {
  return result.score >= result.max / 2 ? "Pass" : "Reject";
}

/** Extracts a spreadsheet ID from a pasted URL or a raw ID. */
export function extractQuizSheetId(urlOrId: string): string {
  const input = String(urlOrId ?? "").trim();
  if (input === "") throw new Error("Invalid Google Sheet URL");
  const fromUrl = input.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (fromUrl) return fromUrl[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(input)) return input;
  throw new Error("Invalid Google Sheet URL");
}

/**
 * Builds the phone->evaluation map from external quiz rows.
 * Column D (index 3) = phone, Column B (index 1) = score ("15 / 20").
 */
export function buildQuizMap(
  externalRows: (string | number | boolean | null | undefined)[][],
): QuizMapResult {
  const map = new Map<string, QuizEntry>();
  let skipped = 0;

  for (const row of externalRows) {
    if (!row || row.length === 0) {
      skipped += 1;
      continue;
    }
    const phone = normalizeSyncPhone(row[3] ?? "");
    const result = parseQuizScore(row.length > 1 ? row[1] : "");
    if (!isSyncablePhone(phone) || !result) {
      skipped += 1;
      continue;
    }
    map.set(phone, { phone, result, status: evaluateQuiz(result) });
  }

  return {
    map,
    entries: [...map].map(([, entry]) => entry),
    skipped,
  };
}
