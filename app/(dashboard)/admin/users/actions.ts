"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { appearanceCells, DEFAULT_APPEARANCE } from "@/lib/appearance";
import { isTestAccount } from "@/lib/userProfile";
import { asSheetText, isValidEmail, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import { encryptNationalId, nationalIdsEqual } from "@/lib/nationalIdSecurity";
import { normalizeCareerPhone } from "@/lib/studentCareer";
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
  const nationalId = profile.nationalId.replace(/[\s-]/g, "");

  const users = await getSystemUsers();
  const excluded = excludeEmail?.toLowerCase().trim();
  const duplicate = users.find(
    (u) =>
      !isTestAccount(u.email) &&
      nationalIdsEqual(u.nationalId, nationalId) &&
      u.email !== excluded,
  );
  if (duplicate) {
    return { success: false, error: "National ID is already registered to another account" };
  }

  const normPhone = normalizeCareerPhone(phoneCheck.normalized!);
  const duplicatePhone = normPhone
    ? users.find(
        (u) =>
          !isTestAccount(u.email) &&
          u.email !== excluded &&
          normalizeCareerPhone(u.phone) === normPhone,
      )
    : undefined;
  if (duplicatePhone) {
    return { success: false, error: "Phone number is already registered to another account" };
  }

  return { success: true, normalized: { name, phone: phoneCheck.normalized!, nationalId } };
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

  const ALLOWED_ROLES = new Set(["system_admin", "admin", "instructor", "coordinator"]);
  const normalizedRole = role.toLowerCase().trim();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    return { success: false, error: "Invalid role" };
  }
  if (typeof passwordPlain !== "string" || passwordPlain.length < 8 || passwordPlain.length > 128) {
    return { success: false, error: "Password must be between 8 and 128 characters" };
  }

  const checked = await validateProfile(email, profile);
  if (!checked.success) return { success: false, error: checked.error };
  const { name, phone, nationalId } = checked.normalized!;

  const hash = await bcrypt.hash(passwordPlain, 10);

  try {
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: "'SystemUsers'!A1",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[
          asSheetText(email.toLowerCase().trim()),
          hash,
          normalizedRole,
          asSheetText(assignedRounds.join(",")),
          "",
          "",
          asSheetText(name),
          asSheetText(phone),
          asSheetText(nationalId ? encryptNationalId(nationalId) : ""),
          "",
          ...appearanceCells(DEFAULT_APPEARANCE),
        ]],
      },
    });
  } catch (error: unknown) {
    console.error("Failed to add user to Sheets:", error);
    return {
      success: false,
      error: `Could not add the user to the Settings spreadsheet. Make sure the service account has Editor access to it. (${error instanceof Error ? error.message : "unknown error"})`,
    };
  }

  revalidatePath("/admin/users");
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

  const ALLOWED_ROLES = new Set(["system_admin", "admin", "instructor", "coordinator"]);
  const normalizedNewRole = newRole.toLowerCase().trim();
  if (!ALLOWED_ROLES.has(normalizedNewRole)) {
    return { success: false, error: "Invalid role" };
  }
  if (
    user.role === "system_admin" &&
    normalizedNewRole !== "system_admin" &&
    users.filter((u) => u.role === "system_admin").length <= 1
  ) {
    return { success: false, error: "Cannot demote the last system_admin" };
  }

  const checked = await validateProfile(newEmail, profile, user.email);
  if (!checked.success) return { success: false, error: checked.error };
  const { name, phone, nationalId } = checked.normalized!;

  let finalHash = user.passwordHash;
  if (newPasswordPlain) {
    if (newPasswordPlain.length < 8 || newPasswordPlain.length > 128) {
      return { success: false, error: "Password must be between 8 and 128 characters" };
    }
    finalHash = await bcrypt.hash(newPasswordPlain, 10);
  }

  try {
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!A${rowIndex + 1}:M${rowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        // Preserve reset-token columns (E:F) unless password was changed.
        values: [[
          asSheetText(normalizedNewEmail),
          finalHash,
          normalizedNewRole,
          asSheetText(newAssignedRounds.join(",")),
          newPasswordPlain ? "" : (user.resetToken || ""),
          newPasswordPlain ? "" : (user.tokenExpiry || ""),
          asSheetText(name),
          asSheetText(phone),
          asSheetText(nationalId ? encryptNationalId(nationalId) : ""),
          user.avatar || "",
          ...appearanceCells({ theme: user.theme, animationsEnabled: user.animationsEnabled, accentColor: user.accentColor }),
        ]],
      },
    });
  } catch (error: unknown) {
    console.error("Failed to save user to Sheets:", error);
    return {
      success: false,
      error: `Could not save the user to the Settings spreadsheet. Make sure the service account has Editor access to it. (${error instanceof Error ? error.message : "unknown error"})`,
    };
  }

  revalidatePath("/admin/users");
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
          asSheetText(u.email),
          u.passwordHash,
          u.role,
          asSheetText((u.assignedRounds || []).join(",")),
          u.resetToken || "",
          u.tokenExpiry || "",
          asSheetText(u.name),
          asSheetText(u.phone),
          asSheetText(u.nationalId ? encryptNationalId(u.nationalId) : ""),
          asSheetText(u.avatar || ""),
          ...appearanceCells({ theme: u.theme, animationsEnabled: u.animationsEnabled, accentColor: u.accentColor }),
        ];
      }),
    },
  });

  revalidatePath("/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  return { success: true };
}

export async function deleteUserAction(rowIndex: number, email: string) {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");

  const globalForUserDelete = globalThis as unknown as {
    itiUserDeleteLock?: boolean;
  };
  if (globalForUserDelete.itiUserDeleteLock) {
    return { success: false, error: "Another user deletion is in progress. Please retry." };
  }
  globalForUserDelete.itiUserDeleteLock = true;

  try {
    invalidateUsersCache();
    const spreadsheetId = getSettingsSpreadsheetId();

    const users = await getSystemUsers();
    const targetEmail = email.toLowerCase().trim();
    const user = users.find((u) => u.rowIndex === rowIndex && u.email === targetEmail);
    if (!user) {
      return { success: false, error: "User not found" };
    }
    
    if (user.role === "system_admin" && users.filter((u) => u.role === "system_admin").length <= 1) {
      return { success: false, error: "Cannot delete the last system_admin" };
    }
    if (user.role === "admin" && users.filter((u) => u.role === "admin").length <= 1) {
      return { success: false, error: "Cannot delete the last admin" };
    }

    const sheets = await getAuthClient();
    const { getSettingsTabsWithIds } = await import("@/lib/googleSheets");
    const tabs = await getSettingsTabsWithIds();
    const sheetId = tabs.find((s) => s.title === "SystemUsers")?.sheetId;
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

    revalidatePath("/admin/users");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    return { success: true };
  } finally {
    globalForUserDelete.itiUserDeleteLock = false;
  }
}
