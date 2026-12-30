/**
 * Round membership hardening (P5) — pure validation + copy planning.
 *
 * Allocation/membership is system_admin-only and NEVER trusts client data:
 * the server re-reads Form_Responses_1 per row before writing. No PII is
 * ever logged. All matching is case-insensitive; phones are digit-normalized.
 */

/** Interview statuses that make an applicant allocatable to a round. */
export const ALLOCATABLE_INTERVIEW_STATUSES = ["approved", "pass"] as const;

/** Applicant is allocatable only when Interview ∈ {Approved, Pass}. */
export function isAllocatableInterview(raw: unknown): boolean {
  const text = String(raw ?? "").trim().toLowerCase();
  return (ALLOCATABLE_INTERVIEW_STATUSES as readonly string[]).includes(text);
}

/** Applicant is unassigned only when the Round cell is blank. */
export function isRoundEmpty(raw: unknown): boolean {
  return String(raw ?? "").trim() === "";
}

/** Digit-only phone normalization for identity matching. */
export function normPhoneDigits(raw: unknown): string {
  return String(raw ?? "").trim().replace(/^'/, "").replace(/\D/g, "");
}

export type RegistrationColumns = {
  interviewIdx: number;
  roundIdx: number;
  phoneIdx: number;
  nameIdx: number;
};

/** Resolve registration column indices from header row (name-based, tolerant). */
export function findRegistrationColumns(headers: string[]): RegistrationColumns {
  const h = headers.map((x) => String(x ?? "").toLowerCase().trim());
  return {
    interviewIdx: h.findIndex((x) => x === "interview" || x.includes("interview")),
    roundIdx: h.findIndex((x) => x === "round"),
    phoneIdx: h.findIndex((x) => x.includes("phone")),
    nameIdx: h.findIndex((x) => x === "name (english)" || x.includes("name")),
  };
}

export type RowRejection = { rowNumber: number; error: string };

export type AllocationReport = {
  allocated: number;
  failed: RowRejection[];
  jobId?: string;
};

/** Pure per-row gate used before any write; `round` = candidate round name. */
export function checkAllocatable(opts: {
  interview: unknown;
  roundCell: unknown;
  roundName: string;
}): { ok: true } | { ok: false; error: string } {
  if (opts.roundName.trim() === "") return { ok: false, error: "Round name is empty" };
  if (!isAllocatableInterview(opts.interview)) {
    return { ok: false, error: `Interview is "${String(opts.interview ?? "").trim() || "empty"}", not Approved/Pass` };
  }
  if (!isRoundEmpty(opts.roundCell)) {
    return { ok: false, error: `Already in round "${String(opts.roundCell).trim()}"` };
  }
  return { ok: true };
}

// ---------- Transfer (round A -> round B, carry every grade cell by header) ----------

export const TRANSFER_CONFIRM_TOKEN = "CONFIRM_TRANSFER";

/** Structural equality for two cell rows (trimmed; null/undefined -> ""). */
export function cellsEqual(a: unknown[] | null | undefined, b: unknown[] | null | undefined): boolean {
  const norm = (row: unknown[] | null | undefined) =>
    (row ?? []).map((c) => String(c ?? "").trim());
  const ra = norm(a);
  const rb = norm(b);
  const len = Math.max(ra.length, rb.length);
  for (let i = 0; i < len; i++) {
    if ((ra[i] ?? "") !== (rb[i] ?? "")) return false;
  }
  return true;
}

const normHeader = (h: unknown): string => String(h ?? "").toLowerCase().trim();

/**
 * Build the appended target row for a transfer: base registration cells
 * (first `baseCount`, default 14) copied verbatim, then every dynamic cell
 * from the source row re-placed under the SAME header in the target sheet
 * (case-insensitive). Target cells with no source counterpart stay "".
 * Nothing grade-related is dropped when the header exists in both.
 */
export function buildTransferRow(
  sourceHeaders: string[],
  sourceCells: unknown[],
  targetHeaders: string[],
  baseCount = 14,
): string[] {
  const srcBaseLen = Math.min(baseCount, sourceCells.length);
  const row: string[] = Array.from({ length: baseCount }, (_, i) =>
    i < srcBaseLen ? String(sourceCells[i] ?? "") : "",
  );

  const targetDynamicCount = Math.max(targetHeaders.length - baseCount, 0);
  const srcByHeader = new Map<string, string>();
  sourceHeaders.forEach((h, i) => {
    const key = normHeader(h);
    if (!key) return;
    // First occurrence wins (duplicate headers must never overwrite).
    if (!srcByHeader.has(key)) srcByHeader.set(key, String(sourceCells[i] ?? ""));
  });

  for (let i = baseCount; i < baseCount + targetDynamicCount; i++) {
    const key = normHeader(targetHeaders[i]);
    row.push(key && srcByHeader.has(key) ? (srcByHeader.get(key) ?? "") : "");
  }
  return row;
}

/** Which dynamic headers will carry source data in a transfer (diagnostic). */
export function carriedHeaders(sourceHeaders: string[], targetHeaders: string[], baseCount = 14): string[] {
  const src = new Set(sourceHeaders.map(normHeader));
  return targetHeaders.slice(baseCount).map(normHeader).filter((h) => h && src.has(h));
}
