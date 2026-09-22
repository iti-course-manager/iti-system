"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient } from "@/lib/googleSheets";
import { getSystemUsers } from "@/lib/users";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";

export async function getUsersAction() {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") throw new Error("Unauthorized");
  return await getSystemUsers();
}

export async function addUserAction(email: string, passwordPlain: string, role: string, assignedRounds: string = "") {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

  const users = await getSystemUsers();
  if (users.find(u => u.email === email.toLowerCase().trim())) {
    return { success: false, error: "User already exists" };
  }

  const hash = await bcrypt.hash(passwordPlain, 10);
  const sheets = await getAuthClient();

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "'SystemUsers'!A1",
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[email.toLowerCase().trim(), hash, role.toLowerCase().trim(), assignedRounds]],
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  return { success: true };
}

export async function updateUserAction(rowIndex: number, currentEmail: string, newEmail: string, newPasswordPlain: string | null, newRole: string, newAssignedRounds: string = "") {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

  // Fetch the current row to see what the current password hash is
  const users = await getSystemUsers();
  const user = users.find(u => u.rowIndex === rowIndex && u.email === currentEmail.toLowerCase().trim());
  if (!user) {
    return { success: false, error: "User not found or index changed" };
  }

  let finalHash = user.passwordHash;
  if (newPasswordPlain) {
    finalHash = await bcrypt.hash(newPasswordPlain, 10);
  }

  const sheets = await getAuthClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'SystemUsers'!A${rowIndex + 1}:D${rowIndex + 1}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[newEmail.toLowerCase().trim(), finalHash, newRole.toLowerCase().trim(), newAssignedRounds]],
    },
  });

  revalidatePath("/(dashboard)/admin/users");
  return { success: true };
}

export async function deleteUserAction(rowIndex: number, email: string) {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") throw new Error("Unauthorized");

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

  const users = await getSystemUsers();
  const user = users.find(u => u.rowIndex === rowIndex && u.email === email.toLowerCase().trim());
  if (!user) {
    return { success: false, error: "User not found" };
  }
  
  if (user.role === "admin" && users.filter(u => u.role === "admin").length <= 1) {
    return { success: false, error: "Cannot delete the last admin" };
  }

  const sheets = await getAuthClient();
  const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
  const sheet = spreadsheet.data.sheets?.find(s => s.properties?.title === "SystemUsers");
  if (!sheet?.properties?.sheetId) throw new Error("Sheet not found");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheet.properties.sheetId,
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
  return { success: true };
}
