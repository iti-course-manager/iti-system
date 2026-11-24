"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { appearanceCells, DEFAULT_APPEARANCE } from "@/lib/appearance";
import { isTestAccount } from "@/lib/userProfile";
import { asSheetText, isValidEmail, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import bcrypt from "bcryptjs";
import { revalidatePath, revalidateTag } from "next/cache";

export type UserProfileInput = {
  name: string;
  phone: string;
  nationalId: string;
};

/**
 * Validates profile fields. Test accounts skip everything; normal accounts
 * must satisfy all three. `excludeEmail` skips that row in the ID-uniqueness
 * check (used on update for the row being edited).
 */
async function validateProfile(
  email: string,
  profile: UserProfileInput,
  excludeEmail?: string,
): Promise<{ success: boolean; error?: string; normalized?: { name: string; phone: string; nationalId: string } }> {
  const normalizedEmail = email.toLowerCase().trim();

  if (!isValidEmail(normalizedEmail)) {
    return { success: false, error: "Invalid email address" };
  }

  if (isTestAccount(normalizedEmail)) {
    return {
      success: true,
      normalized: {
        name: profile.name.trim(),
        phone: profile.phone.trim(),
        nationalId: profile.nationalId.replace(/[\s-]/g, ""),
      },
    };
  }

  const name = profile.name.trim().replace(/\s+/g, " ");
  if (!name) return { success: false, error: "Display name is required" };

  const phoneCheck = validateEgyptianMobile(profile.phone);
  if (!phoneCheck.valid) return { success: false, error: phoneCheck.error };

  const idCheck = validateEgyptianNationalId(profile.nationalId);
  if (!idCheck.valid) return { success: false, error: idCheck.error };

  const cleanId = profile.nationalId.replace(/[\s-]/g, "");
  const users = await getSystemUsers();
  const duplicate = users.find(
    (u) =>
      !isTestAccount(u.email) &&
      u.nationalId.replace(/[\s-]/g, "") === cleanId &&
      u.email !== (excludeEmail || "").toLowerCase().trim(),
  );
  if (duplicate) {
    return { success: false, error: "National ID is already registered to another account" };
  }

  return { success: true, normalized: { name, phone: phoneCheck.normalized!, nationalId: cleanId } };
}

export async function getUsersAction() {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");
  return (await getSystemUsers()).map(toSafeUser);
}

export async function addUserAction(
  email: string,
  passwordPlain: string,
  role: string,
  assignedRounds: string[] = [],
  profile: UserProfileInput = { name: "", phone: "", nationalId: "" },
) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = getSettingsSpreadsheetId();

  const users = await getSystemUsers();
  if (users.find(u => u.email === email.toLowerCase().trim())) {
    return { success: false, error: "User already exists" };
  }

  const checked = await validateProfile(email, profile);
  if (!checked.success) return { success: false, error: checked.error };
  const { name, phone, nationalId } = checked.normalized!;

  const hash = await bcrypt.hash(passwordPlain, 10);
  const sheets = await getAuthClient();

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "'SystemUsers'!A1",
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[
        email.toLowerCase().trim(),
        hash,
        role.toLowerCase().trim(),
        assignedRounds.join(','),
        "",
        "",
        name,
        asSheetText(phone),
        asSheetText(nationalId),
        "",
        ...appearanceCells(DEFAULT_APPEARANCE),
      ]],
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  return { success: true };
}

export async function updateUserAction(
  rowIndex: number,
  currentEmail: string,
  newEmail: string,
  newPasswordPlain: string | null,
  newRole: string,
  newAssignedRounds: string[] = [],
  profile: UserProfileInput = { name: "", phone: "", nationalId: "" },
) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = getSettingsSpreadsheetId();

  // Fetch the current row to see what the current password hash is
  const users = await getSystemUsers();
  const user = users.find(u => u.rowIndex === rowIndex && u.email === currentEmail.toLowerCase().trim());
  if (!user) {
    return { success: false, error: "User not found or index changed" };
  }

  const normalizedNewEmail = newEmail.toLowerCase().trim();
  if (normalizedNewEmail !== user.email) {
    if (!isValidEmail(normalizedNewEmail)) {
      return { success: false, error: "Invalid email address" };
    }
    if (users.some(u => u.email === normalizedNewEmail)) {
      return { success: false, error: "Email is already registered to another account" };
    }
  }

  const checked = await validateProfile(newEmail, profile, user.email);
  if (!checked.success) return { success: false, error: checked.error };
  const { name, phone, nationalId } = checked.normalized!;

  let finalHash = user.passwordHash;
  if (newPasswordPlain) {
    finalHash = await bcrypt.hash(newPasswordPlain, 10);
  }

  const sheets = await getAuthClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'SystemUsers'!A${rowIndex + 1}:M${rowIndex + 1}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      // Preserve reset-token columns (E:F) so in-flight password resets survive edits.
      values: [[
        normalizedNewEmail,
        finalHash,
        newRole.toLowerCase().trim(),
        newAssignedRounds.join(','),
        user.resetToken || "",
        user.tokenExpiry || "",
        name,
        asSheetText(phone),
        asSheetText(nationalId),
        user.avatar || "",
        ...appearanceCells({ theme: user.theme, animationsEnabled: user.animationsEnabled, accentColor: user.accentColor }),
      ]],
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  return { success: true };
}

/**
 * Persists a manual row order (drag-and-drop) by rewriting the data rows in
 * the given email order. Every row keeps its own values; only positions move.
 */
export async function reorderUsersAction(orderedEmails: string[]) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = getSettingsSpreadsheetId();

  const users = await getSystemUsers();
  const normalized = orderedEmails.map((e) => e.toLowerCase().trim());
  const current = new Set(users.map((u) => u.email));

  if (
    normalized.length !== users.length ||
    new Set(normalized).size !== users.length ||
    !normalized.every((e) => current.has(e))
  ) {
    return { success: false, error: "Order does not match existing users — reloading" };
  }

  const byEmail = new Map(users.map((u) => [u.email, u]));
  const sheets = await getAuthClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'SystemUsers'!A2:M${users.length + 1}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: normalized.map((email) => {
        const u = byEmail.get(email)!;
        return [
          u.email,
          u.passwordHash,
          u.role,
          (u.assignedRounds || []).join(","),
          u.resetToken || "",
          u.tokenExpiry || "",
          u.name,
          asSheetText(u.phone),
          asSheetText(u.nationalId),
          u.avatar || "",
          ...appearanceCells({ theme: u.theme, animationsEnabled: u.animationsEnabled, accentColor: u.accentColor }),
        ];
      }),
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  return { success: true };
}

export async function deleteUserAction(rowIndex: number, email: string) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = getSettingsSpreadsheetId();

  const users = await getSystemUsers();
  const user = users.find(u => u.rowIndex === rowIndex && u.email === email.toLowerCase().trim());
  if (!user) {
    return { success: false, error: "User not found" };
  }
  
  if (user.role === "admin" && users.filter(u => u.role === "admin").length <= 1) {
    return { success: false, error: "Cannot delete the last admin" };
  }

  const sheets = await getAuthClient();
  const { getSettingsTabsWithIds } = await import("@/lib/googleSheets");
  const tabs = await getSettingsTabsWithIds();
  const sheetId = tabs.find(s => s.title === "SystemUsers")?.sheetId;
  if (sheetId === undefined) throw new Error("Sheet not found");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "ROWS",
              startIndex: rowIndex, // 0-indexed in API, so rowIndex 1 (Row 2) is startIndex 1
              endIndex: rowIndex + 1,
            },
          },
        },
      ],
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  return { success: true };
}
