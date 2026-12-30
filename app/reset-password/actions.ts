"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { findLiveSystemUserRow, getSystemUsers, upsertSystemUserInDb, invalidateUsersCache } from "@/lib/users";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { checkRateLimitAsync, effectiveIpLimit, ensureRateLimitLoaded, getClientIpFromHeaders } from "@/lib/rateLimit";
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
    await ensureRateLimitLoaded();
    const reqHeaders = await headers();
    const ip = getClientIpFromHeaders(reqHeaders);
    const limit = await checkRateLimitAsync(`reset-pw:ip:${ip}`, effectiveIpLimit(ip, 10), 15 * 60_000);
    if (!limit.allowed) {
      return { success: false, error: "Too many reset attempts. Please try again later." };
    }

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

    // DB first (primary): new hash + clear token/expiry.
    await upsertSystemUserInDb({
      ...user,
      passwordHash: hashedPassword,
      resetToken: "",
      tokenExpiry: "",
      sessionVersion: Number(user.sessionVersion ?? 0) + 1,
    });
    try {
      const { revokeAllMobileTokensForUser } = await import("@/lib/mobileTokens");
      await revokeAllMobileTokensForUser(user.email);
    } catch {
      /* best-effort mobile token revocation */
    }
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });

    // Sheets backup, best-effort (target the live sheet row when known).
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const sheets = await getAuthClient();
      const liveRow = await findLiveSystemUserRow(user.email).catch(() => null);
      const rowToUpdate = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
      if (rowToUpdate >= 2) {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId,
          requestBody: {
            valueInputOption: "RAW",
            data: [
              {
                range: `'SystemUsers'!B${rowToUpdate}:B${rowToUpdate}`,
                values: [[hashedPassword]],
              },
              {
                range: `'SystemUsers'!E${rowToUpdate}:F${rowToUpdate}`,
                values: [["", ""]],
              },
            ],
          },
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up password reset to Sheets (saved in DB):", error);
    }

    return { success: true };
  } catch (error: unknown) {
    console.error("Reset password error:", error);
    return { success: false, error: "Failed to reset password." };
  }
}
