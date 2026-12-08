"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { appearanceCells } from "@/lib/appearance";
import { isTestAccount } from "@/lib/userProfile";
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
          error: "National ID is already registered to another account",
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
      // Preserve every other column (hash, role, rounds, reset tokens,
      // avatar, appearance prefs).
      range: `'SystemUsers'!A${user.rowIndex + 1}:M${user.rowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [
          [
            user.email,
            user.passwordHash,
            user.role,
            (user.assignedRounds || []).join(","),
            user.resetToken || "",
            user.tokenExpiry || "",
            name,
            asSheetText(phone),
            asSheetText(nationalId ? encryptNationalId(nationalId) : ""),
            user.avatar || "",
            ...appearanceCells({
              theme: user.theme,
              animationsEnabled: user.animationsEnabled,
              accentColor: user.accentColor,
            }),
          ],
        ],
      },
    });

    invalidateUsersCache();
    revalidatePath("/(dashboard)/profile");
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

    if (!input.newPassword || input.newPassword.length < 8) {
      return {
        success: false,
        error: "New password must be at least 8 characters",
      };
    }

    const spreadsheetId = getSettingsSpreadsheetId();

    const sheets = await getAuthClient();
    const hash = await bcrypt.hash(input.newPassword, 10);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!B${user.rowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[hash]] },
    });

    invalidateUsersCache();
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to change password:", error);
    return { success: false, error: "Failed to change password" };
  }
}
