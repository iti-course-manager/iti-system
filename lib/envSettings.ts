import "server-only";
import path from "node:path";
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";

// Server-only: node fs. Never import from client components — the page
// passes only descriptors (masked previews, never secret values).

const ENV_PATH = path.join(process.cwd(), ".env.local");

/** Keys that are never read into props, rendered, or written by this UI. */
export const HIDDEN_KEYS = new Set([
  "GOOGLE_PRIVATE_KEY",
  "NEXTAUTH_SECRET",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
  "COORDINATOR_EMAIL",
  "COORDINATOR_PASSWORD",
  "SMTP_PASSWORD",
]);

export type FieldKind = "text" | "email" | "url" | "secret";

export type FieldDef = {
  key: string;
  label: string;
  kind: FieldKind;
  hint: string;
};

export const EDITABLE_FIELDS: FieldDef[] = [
  { key: "MAIN_SPREADSHEET_ID", label: "Main spreadsheet ID", kind: "text", hint: "Data file: responses, rounds, grades" },
  { key: "SETTINGS_SPREADSHEET_ID", label: "Settings spreadsheet ID", kind: "text", hint: "Operational file: users, assignments, finalized" },
  { key: "GOOGLE_CLIENT_EMAIL", label: "Service account email", kind: "email", hint: "Must have Editor access on both sheets" },
  { key: "SMTP_EMAIL", label: "SMTP sender email", kind: "email", hint: "Password-reset mail sender" },
  { key: "NEXT_PUBLIC_BASE_URL", label: "Public base URL", kind: "url", hint: "Used in password-reset links" },
  { key: "GEMINI_API_KEY", label: "Gemini API key", kind: "secret", hint: "Legacy cleaner (blank keeps current)" },
];

export type FieldState = {
  def: FieldDef;
  /** Current value for plain fields; masked preview for secrets. */
  display: string;
  /** True when the running process disagrees with the file (restart needed). */
  stale: boolean;
};

/** Parse .env content into KEY -> VALUE (handles quoted + multiline values). */
export function parseEnvContent(content: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = content.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    i += 1;
    if (!match) continue;
    const [, key, rest] = match;
    if (rest.startsWith('"') && !rest.endsWith('"')) {
      // Multiline double-quoted value: consume until the closing quote.
      const parts = [rest.slice(1)];
      while (i < lines.length) {
        const next = lines[i];
        i += 1;
        if (next.endsWith('"')) {
          parts.push(next.slice(0, -1));
          break;
        }
        parts.push(next);
      }
      out.set(key, parts.join("\n"));
    } else if (
      (rest.startsWith('"') && rest.endsWith('"') && rest.length >= 2) ||
      (rest.startsWith("'") && rest.endsWith("'") && rest.length >= 2)
    ) {
      out.set(key, rest.slice(1, -1));
    } else {
      out.set(key, rest);
    }
  }
  return out;
}

/** Masked preview for secrets (last 4 chars visible at most). */
export function maskPreview(value: string): string {
  if (!value) return "Not set";
  if (value.length <= 4) return "••••";
  return `••••••${value.slice(-4)}`;
}

function quoteIfNeeded(value: string): string {
  return /[\s#]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

/**
 * Returns updated file content with only the given keys replaced/appended.
 * Hidden keys throw — they can never be written through this UI.
 */
export function serializeEnvUpdate(
  content: string,
  updates: Map<string, string>,
): string {
  for (const key of updates.keys()) {
    if (HIDDEN_KEYS.has(key)) throw new Error(`Refusing to write protected key ${key}`);
  }
  const endsWithNewline = content.endsWith("\n");
  const lines = content.split(/\r?\n/);
  const seen = new Set<string>();
  const out = lines.map((line) => {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=.*$/);
    if (match && updates.has(match[1])) {
      seen.add(match[1]);
      return `${match[1]}=${quoteIfNeeded(updates.get(match[1])!)}`;
    }
    return line;
  });
  for (const [key, value] of updates) {
    if (!seen.has(key)) {
      // Drop the trailing empty strings (artifacts of the final newline)
      // so appended keys don't introduce a blank line.
      while (out.length > 0 && out[out.length - 1] === "") out.pop();
      out.push(`${key}=${quoteIfNeeded(value)}`);
      seen.add(key);
    }
  }
  // NOTE: multiline values are replaced by their single-line form above;
  // single-line is how Next/dotenv writes them and parses identically.
  let result = out.join("\n");
  if (endsWithNewline && !result.endsWith("\n")) result += "\n";
  return result;
}

export type SettingsValidation =
  | { valid: true; values: Map<string, string> }
  | { valid: false; errors: Record<string, string> };

const SHEET_ID_RE = /^[A-Za-z0-9-_]{20,}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validates a raw key->value input map (blank secret = keep, filtered out). */
export function validateSettingsInput(input: Record<string, string>): SettingsValidation {
  const errors: Record<string, string> = {};
  const values = new Map<string, string>();
  const defs = new Map(EDITABLE_FIELDS.map((d) => [d.key, d]));
  const MAX_VALUE_LENGTH = 2000;

  for (const [key, raw] of Object.entries(input)) {
    if (HIDDEN_KEYS.has(key) || !defs.has(key)) {
      errors[key] = "This key cannot be edited here";
      continue;
    }
    const def = defs.get(key)!;
    const value = String(raw ?? "").trim();
    if (def.kind === "secret" && value === "") continue; // blank keeps current
    if (value === "") {
      errors[key] = "Value is required";
      continue;
    }
    if (value.length > MAX_VALUE_LENGTH || /[\r\n]/.test(value)) {
      errors[key] = "Value is too long or contains line breaks";
      continue;
    }
    if ((key === "MAIN_SPREADSHEET_ID" || key === "SETTINGS_SPREADSHEET_ID") && !SHEET_ID_RE.test(value)) {
      errors[key] = "Invalid sheet ID";
      continue;
    }
    if (def.kind === "email" && !EMAIL_RE.test(value)) {
      errors[key] = "Invalid email address";
      continue;
    }
    if (def.kind === "url") {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("bad protocol");
      } catch {
        errors[key] = "Invalid URL (must start with http(s)://)";
        continue;
      }
    }
    values.set(key, value);
  }
  return Object.keys(errors).length > 0 ? { valid: false, errors } : { valid: true, values };
}

async function readEnvFile(): Promise<string> {
  return await readFile(ENV_PATH, "utf8");
}

/** Descriptors for the UI: plain values, masked secrets, staleness flags. */
export async function getEnvFieldStates(): Promise<FieldState[]> {
  const parsed = parseEnvContent(await readEnvFile());
  return EDITABLE_FIELDS.map((def) => {
    const fileValue = parsed.get(def.key) ?? "";
    const runtimeValue = process.env[def.key] ?? "";
    return {
      def,
      display: def.kind === "secret" ? maskPreview(fileValue) : fileValue,
      stale: fileValue !== runtimeValue,
    };
  });
}

/** Keys whose file value differs from the running process (restart needed). */
export async function getStaleKeys(): Promise<string[]> {
  const parsed = parseEnvContent(await readEnvFile());
  return EDITABLE_FIELDS.filter((d) => (parsed.get(d.key) ?? "") !== (process.env[d.key] ?? "")).map(
    (d) => d.key,
  );
}

export type SaveResult =
  | { success: true; updated: string[] }
  | { success: false; errors: Record<string, string>; error?: string };

/** Validates, backs up, and writes the allowlisted keys. Never touches hidden keys. */
export async function saveEnvSettings(input: Record<string, string>): Promise<SaveResult> {
  const checked = validateSettingsInput(input);
  if (!checked.valid) return { success: false, errors: checked.errors };
  if (checked.values.size === 0) {
    return { success: false, errors: {}, error: "Nothing to save" };
  }
  try {
    const content = await readEnvFile();
    await mkdir(path.dirname(ENV_PATH), { recursive: true });
    await copyFile(ENV_PATH, `${ENV_PATH}.bak`);
    await writeFile(ENV_PATH, serializeEnvUpdate(content, checked.values), "utf8");
    return { success: true, updated: [...checked.values.keys()] };
  } catch (error) {
    console.error("Save env settings error:", error);
    return { success: false, errors: {}, error: "Failed to write .env.local" };
  }
}
