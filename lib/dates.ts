// Parses sheet timestamps in DD/MM/YYYY format (with optional time suffix).
// Falls back to the native parser for ISO-style values.
// Returns null when the value cannot be parsed.
export function parseSheetDate(value: string): Date | null {
  const datePart = value.split(" ")[0];
  const parts = datePart.split("/");
  if (parts.length === 3) {
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);
    if (
      Number.isInteger(day) && Number.isInteger(month) && Number.isInteger(year) &&
      month >= 1 && month <= 12 && day >= 1 && day <= 31
    ) {
      const parsed = new Date(year, month - 1, day);
      // Guard against overflow (e.g. 31/02 rolling into March).
      if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) {
        return parsed;
      }
      return null;
    }
  }
  const fallback = new Date(value);
  return isNaN(fallback.getTime()) ? null : fallback;
}
