/**
 * Pure helpers for stale-row identity guards.
 * Used before rowNumber-based writes to avoid mutating a different row after
 * sheet reordering/filtering/stale UI.
 */

export type RowIdentity = { phone?: string; name?: string };

export function normalizeRowPhone(v: unknown): string {
  return String(v || "").replace(/\D/g, "").trim();
}

export function normalizeRowName(v: unknown): string {
  return String(v || "").toLowerCase().trim();
}

export function rowIdentityMatches(
  row: unknown[],
  expected: RowIdentity | undefined,
  opts: { phoneIndex: number; nameIndex: number; altNameIndex?: number },
): boolean {
  if (!expected || (!expected.phone && !expected.name)) return true;
  const rowPhone = normalizeRowPhone(row[opts.phoneIndex]);
  const primaryName = row[opts.nameIndex];
  const altName = opts.altNameIndex !== undefined ? row[opts.altNameIndex] : "";
  const rowName = normalizeRowName(primaryName || altName);
  const expPhone = normalizeRowPhone(expected.phone);
  const expName = normalizeRowName(expected.name);
  const phoneOk = !expPhone || !rowPhone || rowPhone === expPhone;
  const nameOk = !expName || !rowName || rowName === expName;
  return phoneOk && nameOk;
}
