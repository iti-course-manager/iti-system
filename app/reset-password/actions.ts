"use server";

import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { getAuthClient } from "@/lib/googleSheets";
import { revalidateTag } from "next/cache";
import bcrypt from "bcryptjs";

export async function resetPasswordAction(token: string, newPasswordPlain: string) {
  try {
    const users = await getSystemUsers();
    
    // Find user with matching token
    const user = users.find(u => u.resetToken === token);
    
    if (!user) {
      return { success: false, error: "Invalid or expired token." };
    }
    
    // Check expiry
    if (!user.tokenExpiry || new Date(user.tokenExpiry) < new Date()) {
      return { success: false, error: "Token has expired. Please request a new password reset." };
    }
    
    // Hash new password
    const hashedPassword = await bcrypt.hash(newPasswordPlain, 10);
    
    // Update spreadsheet: password in col B, clear token in col E and expiry in col F
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing spreadsheet ID");
    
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
