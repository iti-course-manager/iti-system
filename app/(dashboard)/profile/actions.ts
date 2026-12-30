"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { findLiveSystemUserRow, getSystemUsers, upsertSystemUserInDb, invalidateUsersCache } from "@/lib/users";
import { checkRateLimitAsync, ensureRateLimitLoaded } from "@/lib/rateLimit";
import { isTestAccount } from "@/lib/userProfile";
import { normalizeCareerPhone } from "@/lib/studentCareer";
import {
  validateEgyptianMobile,
  validateEgyptianNationalId,
  asSheetText,
} from "@/lib/validators";
import { encryptNationalId, nationalIdsEqual } from "@/lib/nationalIdSecurity";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";

/**
 * Self-service profile edit. Identity fields (email, role, rounds) are
 * intentionally NOT writable here — only name/phone/nationalId.
 */
export async function updateOwnProfileAction(input: {
  name: string;
  phone: string;
  nationalId: string;
}) {
  try {
    const session = await getRequiredSession();
    const email = (session.user.email || "").toLowerCase().trim();
    if (!email) return { success: false, error: "Unauthorized" };

    const users = await getSystemUsers();
    const user = users.find((u) => u.email === email);
    if (!user) return { success: false, error: "Account not found" };

    const exempt = isTestAccount(user.email);

    const name = input.name.trim().replace(/\s+/g, " ");
    if (!exempt && !name) {
      return { success: false, error: "Display name is required" };
    }

    let phone = "";
    let nationalId = "";
    if (!exempt) {
      const phoneCheck = validateEgyptianMobile(input.phone);
      if (!phoneCheck.valid) return { success: false, error: phoneCheck.error };
      phone = phoneCheck.normalized!;

      const idCheck = validateEgyptianNationalId(input.nationalId);
      if (!idCheck.valid) return { success: false, error: idCheck.error };
      nationalId = input.nationalId.replace(/[\s-]/g, "");

      const duplicate = users.find(
        (u) =>
          !isTestAccount(u.email) &&
          nationalIdsEqual(u.nationalId, nationalId) &&
          u.email !== user.email,
      );
      if (duplicate) {
        return {
          success: false,
          error: "Could not save profile changes. Please verify your details or contact an administrator.",
        };
      }

      const normPhone = normalizeCareerPhone(phone);
      const duplicatePhone = normPhone
        ? users.find(
            (u) =>
              !isTestAccount(u.email) &&
              u.email !== user.email &&
              normalizeCareerPhone(u.phone) === normPhone,
          )
        : undefined;
      if (duplicatePhone) {
        return {
          success: false,
          error: "Could not save profile changes. Please verify your details or contact an administrator.",
        };
      }
    } else {
      phone = input.phone.trim();
      nationalId = input.nationalId.replace(/[\s-]/g, "");
    }

    // DB first (primary), Sheets backup best-effort. Only self-service
    // columns (name/phone/nationalId) are written — role, rounds,
    // passwordHash, tokens and avatar stay untouched here.
    try {
      await upsertSystemUserInDb({ ...user, name, phone, nationalId });
    } catch (error: unknown) {
      console.error("Failed to update profile in DB:", error);
      return { success: false, error: "Failed to update profile" };
    }
    invalidateUsersCache();

    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const sheets = await getAuthClient();
      const liveRow = await findLiveSystemUserRow(user.email).catch(() => null);
      const sheetRow = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
      if (sheetRow >= 2) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'SystemUsers'!G${sheetRow}:I${sheetRow}`,
          valueInputOption: "RAW",
          requestBody: {
            values: [[
              asSheetText(name),
              asSheetText(phone),
              asSheetText(nationalId ? encryptNationalId(nationalId) : ""),
            ]],
          },
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up profile to Sheets (saved in DB):", error);
    }

    invalidateUsersCache();
    revalidatePath("/profile");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: "Updated own profile" }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update profile:", error);
    return { success: false, error: "Failed to update profile" };
  }
}

export async function changeOwnPasswordAction(input: {
  currentPassword: string;
  newPassword: string;
}) {
  try {
    const session = await getRequiredSession();
    const email = (session.user.email || "").toLowerCase().trim();
    if (!email) return { success: false, error: "Unauthorized" };

    await ensureRateLimitLoaded();
    const pwLimit = await checkRateLimitAsync(`change-pw:${email}`, 10, 15 * 60_000);
    if (!pwLimit.allowed) {
      return { success: false, error: "Too many password change attempts. Please try again later." };
    }

    const users = await getSystemUsers();
    const user = users.find((u) => u.email === email);
    if (!user) return { success: false, error: "Account not found" };

    const matches = await bcrypt.compare(
      input.currentPassword,
      user.passwordHash,
    );
    if (!matches) {
      return { success: false, error: "Current password is incorrect" };
    }

    if (!input.newPassword || input.newPassword.length < 8 || input.newPassword.length > 128) {
      return {
        success: false,
        error: "New password must be between 8 and 128 characters",
      };
    }

    const hash = await bcrypt.hash(input.newPassword, 10);

    // DB first (primary): new hash + clear any active reset token.
    try {
      await upsertSystemUserInDb({
        ...user,
        passwordHash: hash,
        resetToken: "",
        tokenExpiry: "",
        sessionVersion: Number(user.sessionVersion ?? 0) + 1,
      });
      try {
        const { revokeAllMobileTokensForUser } = await import("@/lib/mobileTokens");
        await revokeAllMobileTokensForUser(email);
      } catch {
        /* best-effort mobile token revocation */
      }
    } catch (error: unknown) {
      console.error("Failed to change password in DB:", error);
      return { success: false, error: "Failed to change password" };
    }
    invalidateUsersCache();

    // Sheets backup, best-effort.
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const sheets = await getAuthClient();
      const liveRow = await findLiveSystemUserRow(email).catch(() => null);
      const sheetRow = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
      if (sheetRow >= 2) {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId,
          requestBody: {
            valueInputOption: "RAW",
            data: [
              { range: `'SystemUsers'!B${sheetRow}`, values: [[hash]] },
              { range: `'SystemUsers'!E${sheetRow}:F${sheetRow}`, values: [["", ""]] },
            ],
          },
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up password change to Sheets (saved in DB):", error);
    }

    invalidateUsersCache();
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to change password:", error);
    return { success: false, error: "Failed to change password" };
  }
}
