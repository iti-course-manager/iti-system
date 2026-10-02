import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAuthClient } from "@/lib/googleSheets";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";

// Server-only: uses node fs. Never import from client components.

export const AVATAR_DIR = path.join(process.cwd(), "uploads", "avatars");
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

/** Sniff magic bytes so renamed executables can't pass as images. */
export function sniffImageMime(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length > 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buf.length > 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function isAvatarToken(value: string): boolean {
  return /^[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(value);
}

export function contentTypeForToken(token: string): string {
  if (token.endsWith(".png")) return "image/png";
  if (token.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

async function writeAvatarCell(email: string, token: string): Promise<boolean> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) return false;
  const users = await getSystemUsers();
  const user = users.find((u) => u.email === email.toLowerCase().trim());
  if (!user) return false;
  const sheets = await getAuthClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'SystemUsers'!J${user.rowIndex + 1}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[token]] },
  });
  invalidateUsersCache();
  return true;
}

export async function saveAvatarUpload(
  email: string,
  buf: Buffer,
  claimedMime: string,
): Promise<{ success: boolean; error?: string; token?: string }> {
  if (buf.length === 0) return { success: false, error: "Empty file" };
  if (buf.length > AVATAR_MAX_BYTES) {
    return { success: false, error: "Photo must be 2MB or smaller" };
  }

  const sniffed = sniffImageMime(buf);
  if (!sniffed || !(sniffed in MIME_EXT)) {
    return { success: false, error: "Only JPEG, PNG, or WebP photos are allowed" };
  }
  if (claimedMime && claimedMime !== sniffed) {
    return { success: false, error: "File content does not match its type" };
  }

  const users = await getSystemUsers();
  const user = users.find((u) => u.email === email.toLowerCase().trim());
  if (!user) return { success: false, error: "Account not found" };

  const token = `${randomUUID()}${MIME_EXT[sniffed]}`;
  await mkdir(AVATAR_DIR, { recursive: true });
  await writeFile(path.join(AVATAR_DIR, token), buf);

  // Remove the previous photo after the new one lands.
  if (user.avatar && isAvatarToken(user.avatar) && user.avatar !== token) {
    try {
      await unlink(path.join(AVATAR_DIR, path.basename(user.avatar)));
    } catch {
      /* already gone — ignore */
    }
  }

  const ok = await writeAvatarCell(email, token);
  if (!ok) {
    try {
      await unlink(path.join(AVATAR_DIR, token));
    } catch {
      /* best effort cleanup */
    }
    return { success: false, error: "Failed to save photo" };
  }
  return { success: true, token };
}

export async function removeAvatar(email: string): Promise<{ success: boolean; error?: string }> {
  const users = await getSystemUsers();
  const user = users.find((u) => u.email === email.toLowerCase().trim());
  if (!user) return { success: false, error: "Account not found" };

  if (user.avatar && isAvatarToken(user.avatar)) {
    try {
      await unlink(path.join(AVATAR_DIR, path.basename(user.avatar)));
    } catch {
      /* already gone — ignore */
    }
  }
  const ok = await writeAvatarCell(email, "");
  if (!ok) return { success: false, error: "Failed to remove photo" };
  return { success: true };
}

export async function readAvatarFile(token: string): Promise<Buffer | null> {
  if (!isAvatarToken(token)) return null;
  try {
    return await readFile(path.join(AVATAR_DIR, path.basename(token)));
  } catch {
    return null;
  }
}
