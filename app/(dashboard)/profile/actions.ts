"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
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
    const email = session.user.email || "";
    if (!email) return { success: false, error: "Unauthorized" };

    const users = await getSystemUsers();
    const user = users.find((u) => u.email === email.toLowerCase().trim());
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

    const spreadsheetId = getSettingsSpreadsheetId();

    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      // Write ONLY self-service columns G:I (Name, Phone, NationalId) so
      // stale caches can never overwrite role, rounds, passwordHash, or tokens.
      range: `'SystemUsers'!G${user.rowIndex + 1}:I${user.rowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [
          [
            asSheetText(name),
            asSheetText(phone),
            asSheetText(nationalId ? encryptNationalId(nationalId) : ""),
          ],
        ],
      },
    });

    invalidateUsersCache();
    revalidatePath("/profile");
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
    const email = session.user.email || "";
    if (!email) return { success: false, error: "Unauthorized" };

    const users = await getSystemUsers();
    const user = users.find((u) => u.email === email.toLowerCase().trim());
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

    const spreadsheetId = getSettingsSpreadsheetId();

    const sheets = await getAuthClient();
    const hash = await bcrypt.hash(input.newPassword, 10);
    // Update password hash (B) and clear any active password-reset token/expiry (E:F).
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "USER_ENTERED",
        data: [
          { range: `'SystemUsers'!B${user.rowIndex + 1}`, values: [[hash]] },
          { range: `'SystemUsers'!E${user.rowIndex + 1}:F${user.rowIndex + 1}`, values: [["", ""]] },
        ],
      },
    });

    invalidateUsersCache();
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to change password:", error);
    return { success: false, error: "Failed to change password" };
  }
}
