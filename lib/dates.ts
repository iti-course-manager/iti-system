// Parses sheet timestamps in DD/MM/YYYY format or YYYY-MM-DD calendar strings
// as local midnight, falling back to native parsing for full ISO/text timestamps.
// Returns null when the value cannot be parsed.
export function parseSheetDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const datePart = trimmed.split(/\s+/)[0];

  if (datePart.includes("/")) {
    const parts = datePart.split("/");
    if (parts.length !== 3) return null;
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);
    if (
      !Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year) ||
      year < 1000 || year > 9999 ||
      month < 1 || month > 12 || day < 1 || day > 31
    ) {
      return null;
    }
    const parsed = new Date(year, month - 1, day);
    // Guard against overflow (e.g. 31/02 rolling into March).
    if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) {
      return parsed;
    }
    return null;
  }

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|\s|T)/i.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const parsed = new Date(year, month - 1, day);
    if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
      return null;
    }
    if (/^\d{4}-\d{1,2}-\d{1,2}T/i.test(trimmed)) {
      const full = new Date(trimmed);
      return isNaN(full.getTime()) ? null : full;
    }
    return parsed;
  }

  if (/^\d+$/.test(trimmed)) return null;

  const fallback = new Date(trimmed);
  return isNaN(fallback.getTime()) ? null : fallback;
}
