// Canonical derived-login-email scheme for ambassador/coordinator batches.
// Extracted from the one-time import job so the rule is testable, reusable,
// and cannot silently drift: lowercase full name, whitespace runs become
// single dots, anything outside [a-z.] is stripped, dots collapsed/trimmed.

export function ambassadorEmailFor(fullName: string): string {
  const local = fullName
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ".")
    .replace(/[^a-z.]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.|\.$/g, "");
  return `${local}@gmail.com`;
}
