import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  normalizeCareerNationalId,
  normalizeCareerPhone,
} from "@/lib/studentCareer";

export const PROFILE_TOKEN_PREFIX = "pt_";
const DEFAULT_TTL_MS = 24 * 60 * 60_000;
const IV_BYTES = 12;

type TokenPayload = {
  nid: string;
  p: string;
  exp: number;
  sub?: string;
};

function deriveKey(secret: string): Buffer {
  return createHash("sha256")
    .update(`iti:student-profile-token:v2:${secret}`)
    .digest();
}

function resolveSecret(override?: string): string {
  return override ?? process.env.NEXTAUTH_SECRET ?? "";
}

/**
 * Encrypts an opaque, short-lived student lookup token (AES-256-GCM) so
 * non-admin staff can open StudentProfileModal and `/students/[token]` without
 * raw phone or National ID PII ever reaching the browser. Optionally binds the
 * token to the viewing staff member's email (`sub`).
 */
export function signStudentProfileToken(
  input: { nationalId?: string | null; phone?: string | null; viewerEmail?: string | null },
  ttlMs = DEFAULT_TTL_MS,
  secretOverride?: string,
): string {
  const secret = resolveSecret(secretOverride);
  if (!secret) return "";
  const nid = normalizeCareerNationalId(input.nationalId);
  const p = normalizeCareerPhone(input.phone);
  if (!nid && !p) return "";

  const sub = String(input.viewerEmail ?? "").toLowerCase().trim();
  const payloadObj: TokenPayload = {
    nid,
    p,
    exp: Date.now() + ttlMs,
    ...(sub ? { sub } : {}),
  };

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret), iv);
  const plaintext = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PROFILE_TOKEN_PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function verifyStudentProfileToken(
  token: unknown,
  secretOverride?: string,
  expectedViewerEmail?: string | null,
): { nationalId: string; phone: string } | null {
  if (typeof token !== "string" || !token.startsWith(PROFILE_TOKEN_PREFIX)) return null;
  const secret = resolveSecret(secretOverride);
  if (!secret) return null;

  const body = token.slice(PROFILE_TOKEN_PREFIX.length);
  const parts = body.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;

  const [ivB64, tagB64, ctB64] = parts;
  try {
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(ctB64, "base64url");
    if (iv.length !== IV_BYTES || tag.length !== 16 || ciphertext.length === 0) return null;

    const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret), iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext) as TokenPayload;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return null;

    if (expectedViewerEmail !== undefined && expectedViewerEmail !== null) {
      const expected = String(expectedViewerEmail).toLowerCase().trim();
      if (!expected || !parsed.sub || parsed.sub !== expected) return null;
    }

    const nationalId = normalizeCareerNationalId(parsed.nid);
    const phone = normalizeCareerPhone(parsed.p);
    if (!nationalId && !phone) return null;
    return { nationalId, phone };
  } catch {
    return null;
  }
}
