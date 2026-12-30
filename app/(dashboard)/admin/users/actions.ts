"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { getSystemUsers, getSystemUserFromDb, invalidateUsersCache, upsertSystemUserInDb, deleteSystemUserFromDb, reorderSystemUsersInDb, findLiveSystemUserRow, type SystemUser } from "@/lib/users";
import { appearanceCells, DEFAULT_APPEARANCE } from "@/lib/appearance";
import { isTestAccount } from "@/lib/userProfile";
import { asSheetText, isValidEmail, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import { encryptNationalId, nationalIdsEqual } from "@/lib/nationalIdSecurity";
import { normalizeCareerPhone } from "@/lib/studentCareer";
import bcrypt from "bcryptjs";
import { revalidatePath, revalidateTag } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";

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

  // DB first (primary store), Sheets backup best-effort.
  try {
    await upsertSystemUserInDb({
      email: email.toLowerCase().trim(),
      passwordHash: hash,
      role: normalizedRole as SystemUser["role"],
      assignedRounds,
      resetToken: "",
      tokenExpiry: "",
      name,
      phone,
      nationalId,
      avatar: "",
      theme: DEFAULT_APPEARANCE.theme,
      animationsEnabled: DEFAULT_APPEARANCE.animationsEnabled,
      accentColor: DEFAULT_APPEARANCE.accentColor,
      rowIndex: -1,
    });
  } catch (error: unknown) {
    console.error("Failed to add user to DB:", error);
    return { success: false, error: "Could not save the user to the database." };
  }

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
    // Saved in DB; the nightly/manual Push reconciles the Sheets backup.
    console.error("Failed to back up new user to Sheets (saved in DB):", error);
  }

  revalidatePath("/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Created user: ${email.toLowerCase().trim()} (${normalizedRole})` }); } catch {}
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
  const securityChanged =
    Boolean(newPasswordPlain) ||
    normalizedNewRole !== user.role ||
    normalizedNewEmail !== user.email;

  // DB first (primary store). Resolve the live sheet row for the backup write
  // (DB rowIndex may be -1 for DB-created users).
  const liveRow = await findLiveSystemUserRow(user.email).catch(() => null);
  const sheetRow = liveRow?.sheetRow ?? (rowIndex >= 1 ? rowIndex + 1 : -1);
  // Preserve latest avatar (owned by /api/avatar; may have been uploaded/reset just before this save).
  // Use DB value when the user exists (including explicit empty = removed).
  let latestAvatar = user.avatar;
  try {
    const fresh = await getSystemUserFromDb(user.email);
    if (fresh) latestAvatar = fresh.avatar || "";
  } catch {
    // fall back to cached avatar
  }
  try {
    if (normalizedNewEmail !== user.email) {
      await deleteSystemUserFromDb(user.email);
    }
    await upsertSystemUserInDb({
      ...user,
      email: normalizedNewEmail,
      passwordHash: finalHash,
      role: normalizedNewRole as SystemUser["role"],
      assignedRounds: newAssignedRounds,
      resetToken: newPasswordPlain ? "" : user.resetToken,
      tokenExpiry: newPasswordPlain ? "" : user.tokenExpiry,
      name,
      phone,
      nationalId,
      avatar: latestAvatar,
      sessionVersion: securityChanged
        ? Number(user.sessionVersion ?? 0) + 1
        : Number(user.sessionVersion ?? 0),
    });
  } catch (error: unknown) {
    console.error("Failed to save user to DB:", error);
    return { success: false, error: "Could not save the user to the database." };
  }
  invalidateUsersCache();
  if (securityChanged) {
    try {
      const { revokeAllMobileTokensForUser } = await import("@/lib/mobileTokens");
      await revokeAllMobileTokensForUser(user.email);
      if (normalizedNewEmail !== user.email) {
        await revokeAllMobileTokensForUser(normalizedNewEmail);
      }
    } catch {
      /* best-effort mobile token revocation */
    }
  }

  // Sheets backup, best-effort (Push reconciles any lag).
  try {
    if (sheetRow >= 2) {
      const sheets = await getAuthClient();
      // The Avatar cell (J) is owned exclusively by /api/avatar (upload/remove,
      // verified writes). Never rewrite it here from a cached read, or a fresh
      // upload gets clobbered by this save.
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: [
            {
              range: `'SystemUsers'!A${sheetRow}:I${sheetRow}`,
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
              ]],
            },
            {
              range: `'SystemUsers'!K${sheetRow}:M${sheetRow}`,
              values: [appearanceCells({ theme: user.theme, animationsEnabled: user.animationsEnabled, accentColor: user.accentColor })],
            },
          ],
        },
      });
    }
  } catch (error: unknown) {
    console.error("Failed to back up user save to Sheets (saved in DB):", error);
  }

  revalidatePath("/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Updated user: ${normalizedNewEmail} (${normalizedNewRole})` }); } catch {}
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

  // DB first (primary order), Sheets backup best-effort.
  try {
    await reorderSystemUsersInDb(normalized);
  } catch (error: unknown) {
    console.error("Failed to reorder users in DB:", error);
    return { success: false, error: "Could not save the new order to the database." };
  }
  invalidateUsersCache();

  try {
    const sheets = await getAuthClient();
    // Avatar (J) is owned by /api/avatar; reordering must not rewrite it.
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "USER_ENTERED",
        data: [
          {
            range: `'SystemUsers'!A2:I${users.length + 1}`,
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
              ];
            }),
          },
          {
            range: `'SystemUsers'!K2:M${users.length + 1}`,
            values: normalized.map((email) => {
              const u = byEmail.get(email)!;
              return appearanceCells({ theme: u.theme, animationsEnabled: u.animationsEnabled, accentColor: u.accentColor });
            }),
          },
        ],
      },
    });
  } catch (error: unknown) {
    console.error("Failed to back up reorder to Sheets (saved in DB):", error);
  }

  revalidatePath("/admin/users");
  invalidateUsersCache();
  revalidateTag("users", { expire: 0 });
  try { const s = await getRequiredSession(); await logActivity({ actor: s.user.email || "", action: "system-change", round: "", detail: `Reordered users list (${orderedEmails.length})` }); } catch {}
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

    // DB first (primary), Sheets backup best-effort. Resolve the live sheet
    // row first (DB rowIndex may be -1 for DB-created users).
    const liveRow = await findLiveSystemUserRow(targetEmail).catch(() => null);
    try {
      await deleteSystemUserFromDb(targetEmail);
    } catch (error: unknown) {
      console.error("Failed to delete user from DB:", error);
      return { success: false, error: "Could not delete the user from the database." };
    }
    try {
      const { revokeAllMobileTokensForUser } = await import("@/lib/mobileTokens");
      await revokeAllMobileTokensForUser(targetEmail);
    } catch {
      /* best-effort mobile token revocation */
    }
    invalidateUsersCache();

    try {
      const sheets = await getAuthClient();
      const { getSettingsTabsWithIds } = await import("@/lib/googleSheets");
      const tabs = await getSettingsTabsWithIds();
      const sheetId = tabs.find((s) => s.title === "SystemUsers")?.sheetId;
      const sheetStartIndex = liveRow ? liveRow.sheetRow - 1 : rowIndex;
      if (sheetId !== undefined) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                deleteDimension: {
                  range: {
                    sheetId: sheetId,
                    dimension: "ROWS",
                    startIndex: sheetStartIndex, // 0-indexed in API: sheet row N -> N-1
                    endIndex: sheetStartIndex + 1,
                  },
                },
              },
            ],
          },
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up user deletion to Sheets (deleted in DB):", error);
    }

    revalidatePath("/admin/users");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Deleted user: ${targetEmail}` }); } catch {}
    return { success: true };
  } finally {
    globalForUserDelete.itiUserDeleteLock = false;
  }
}
