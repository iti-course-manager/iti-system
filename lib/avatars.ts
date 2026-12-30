import { randomUUID } from "node:crypto";
import path from "node:path";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { revalidatePath, revalidateTag } from "next/cache";
import { findLiveSystemUserRow, getSystemUsers, invalidateUsersCache, upsertSystemUserInDb } from "@/lib/users";
import { deleteObject, getObject, putObject } from "@/lib/server/storage";

// Server-only. Storage backend is local disk by default, or S3 when STORAGE_BACKEND=s3.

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
  // DB first (primary): the avatar token lives on the DB user doc; the sheet
  // Avatar cell is a best-effort backup written afterwards.
  const users = await getSystemUsers().catch(() => []);
  const user = users.find((u) => u.email === email.toLowerCase().trim());
  if (!user) return false;
  try {
    await upsertSystemUserInDb({ ...user, avatar: token });
  } catch (error) {
    console.error(`Avatar DB write failed for ${email}:`, error);
    return false;
  }
  invalidateUsersCache();
  revalidatePath("/admin/users");
  revalidatePath("/profile");
  revalidatePath("/admin/live-board");
  revalidateTag("users", { expire: 0 });

  // Sheets backup (target the live sheet row; failures never fail the save).
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();
    const liveRow = await findLiveSystemUserRow(email).catch(() => null);
    const sheetRow = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
    if (sheetRow < 2) return true;
    const cell = `J${sheetRow}`;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!${cell}`,
      valueInputOption: "RAW",
      requestBody: { values: [[token]] },
    });
    // Read-back verification of the backup when the sheet is reachable.
    try {
      const check = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'SystemUsers'!${cell}`,
        valueRenderOption: "FORMATTED_VALUE",
      });
      const stored = String(check.data.values?.[0]?.[0] ?? "").trim().replace(/^'/, "");
      if (stored !== token) {
        console.error(`Avatar sheet backup mismatch for ${email}: stored=${stored || "<empty>"}`);
      }
    } catch (error) {
      console.error(`Avatar sheet backup verification read failed for ${email}:`, error);
    }
  } catch (error) {
    console.error(`Avatar sheet backup failed for ${email} (saved in DB):`, error);
  }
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
  await putObject(`avatars/${token}`, buf, sniffed);

  const ok = await writeAvatarCell(email, token);
  if (!ok) {
    // New file never landed in the DB/sheet: remove it, KEEP the old photo.
    await deleteObject(`avatars/${token}`);
    return { success: false, error: "Failed to save photo" };
  }

  // New photo verified in the DB/sheet — now the old file can go.
  if (user.avatar && isAvatarToken(user.avatar) && user.avatar !== token) {
    await deleteObject(`avatars/${path.basename(user.avatar)}`);
  }
  return { success: true, token };
}

export async function removeAvatar(email: string): Promise<{ success: boolean; error?: string }> {
  const users = await getSystemUsers();
  const user = users.find((u) => u.email === email.toLowerCase().trim());
  if (!user) return { success: false, error: "Account not found" };

  // Clear the sheet reference first (verified); only delete the file once
  // the cell no longer points at it — a failed write keeps the photo.
  const ok = await writeAvatarCell(email, "");
  if (!ok) return { success: false, error: "Failed to remove photo" };

  if (user.avatar && isAvatarToken(user.avatar)) {
    await deleteObject(`avatars/${path.basename(user.avatar)}`);
  }
  return { success: true };
}

export async function readAvatarFile(token: string): Promise<Buffer | null> {
  if (!isAvatarToken(token)) return null;
  const key = `avatars/${path.basename(token)}`;
  const stored = await getObject(key);
  if (stored) return stored;
  // Migration fallback: older local uploads when S3 backend is enabled.
  try {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    return await readFile(join(process.cwd(), "uploads", "avatars", path.basename(token)));
  } catch {
    return null;
  }
}
