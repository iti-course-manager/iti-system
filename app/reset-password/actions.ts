"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { revalidateTag } from "next/cache";
import bcrypt from "bcryptjs";

function tokensMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function resetPasswordAction(token: string, newPasswordPlain: string) {
  try {
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return { success: false, error: "Invalid or expired token." };
    }
    if (typeof newPasswordPlain !== "string" || newPasswordPlain.length < 8 || newPasswordPlain.length > 128) {
      return { success: false, error: "Password must be between 8 and 128 characters." };
    }

    const users = await getSystemUsers();
    const tokenHash = createHash("sha256").update(cleanToken).digest("hex");

    // Find user with matching hashed token using constant-time comparison
    const user = users.find((u) => u.resetToken && tokensMatch(u.resetToken, tokenHash));

    if (!user) {
      return { success: false, error: "Invalid or expired token." };
    }

    // Check expiry (fail closed on missing or unparseable timestamps)
    const expMs = user.tokenExpiry ? Date.parse(user.tokenExpiry) : NaN;
    if (!Number.isFinite(expMs) || expMs < Date.now()) {
      return { success: false, error: "Token has expired. Please request a new password reset." };
    }
    
    // Hash new password
    const hashedPassword = await bcrypt.hash(newPasswordPlain, 10);
    
    // Update spreadsheet: password in col B, clear token in col E and expiry in col F
    const spreadsheetId = getSettingsSpreadsheetId();
    
    const sheets = await getAuthClient();
    const rowToUpdate = user.rowIndex + 1; // +1 for 1-based indexing
    
    // 1. Update Password (B)
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!B${rowToUpdate}:B${rowToUpdate}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[hashedPassword]]
      }
    });
    
    // 2. Clear Token and Expiry (E, F)
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!E${rowToUpdate}:F${rowToUpdate}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [["", ""]]
      }
    });
    
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });

    return { success: true };
  } catch (error: unknown) {
    console.error("Reset password error:", error);
    return { success: false, error: "Failed to reset password." };
  }
}
