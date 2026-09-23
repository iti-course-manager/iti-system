import { getAuthClient } from "@/lib/googleSheets";
import { cache } from "react";

export type SystemUser = {
  email: string;
  passwordHash: string;
  role: string;
  assignedRounds?: string[];
  resetToken?: string;
  tokenExpiry?: string;
  rowIndex: number; // 0-indexed mapped to row in sheet
};

export const getSystemUsers = cache(async (): Promise<SystemUser[]> => {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    console.error("MAIN_SPREADSHEET_ID missing");
    return [];
  }

  try {
    const sheets = await getAuthClient();
    
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: "'SystemUsers'!A:F"
      });
    } catch (error: any) {
      if (error.code === 400 || (error.message && error.message.includes("Unable to parse range"))) {
        // Create the tab if it doesn't exist
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                addSheet: {
                  properties: {
                    title: "SystemUsers",
                    gridProperties: { frozenRowCount: 1 }
                  }
                }
              }
            ]
          }
        });
        // Add headers and initial admin user
        const bcrypt = require('bcryptjs');
        const defaultAdminPass = await bcrypt.hash(process.env.ADMIN_PASSWORD || "admin123", 10);
        const defaultAdminEmail = process.env.ADMIN_EMAIL || "admin@iti.local";
        
        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: "'SystemUsers'!A1",
          valueInputOption: "USER_ENTERED",
          requestBody: {
            values: [
              ["Email", "PasswordHash", "Role", "AssignedRounds", "ResetToken", "TokenExpiry"],
              [defaultAdminEmail, defaultAdminPass, "admin", "", "", ""]
            ]
          }
        });
        
        return [{
          email: defaultAdminEmail,
          passwordHash: defaultAdminPass,
          role: "admin",
          rowIndex: 1
        }];
      }
      throw error;
    }
    
    const rows = response.data.values || [];
    if (rows.length <= 1) return []; // Only headers or empty
    
    return rows.slice(1).map((row, index) => ({
      email: row[0]?.toLowerCase().trim() || "",
      passwordHash: row[1] || "",
      role: row[2]?.toLowerCase().trim() || "coordinator",
      assignedRounds: row[3] ? row[3].split(',').map((s: string) => s.trim()).filter(Boolean) : undefined,
      resetToken: row[4] || "",
      tokenExpiry: row[5] || "",
      rowIndex: index + 1 // +1 for skipping header row
    })).filter(u => u.email);

  } catch (error) {
    console.error("Error getting system users:", error);
    return [];
  }
});
