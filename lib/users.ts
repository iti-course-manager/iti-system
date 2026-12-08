import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { parseAppearancePrefs } from "@/lib/appearance";
import { decryptNationalId } from "@/lib/nationalIdSecurity";
import { cache } from "react";
import bcrypt from "bcryptjs";

import type { SystemUser } from "@/lib/userProfile";

export type { SystemUser };

/**
 * In-memory cache for the SystemUsers tab. unstable_cache is bypassed during
 * dev rendering; this module-level cache survives across requests. Every user
 * mutation calls invalidateUsersCache() to keep it fresh (TTL is a backstop).
 */
const usersCacheTtlMs = 5 * 60_000;
let usersCache: { data: SystemUser[]; ts: number } | null = null;

export function invalidateUsersCache(): void {
  usersCache = null;
}

export const getSystemUsers = cache(async (): Promise<SystemUser[]> => {
  if (usersCache && Date.now() - usersCache.ts < usersCacheTtlMs) return usersCache.data;
  const users = await fetchSystemUsers();
  usersCache = { data: users, ts: Date.now() };
  return users;
});

async function fetchSystemUsers(): Promise<SystemUser[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    return [];
  }

  try {
    const sheets = await getAuthClient();
    
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: "'SystemUsers'!A:M"
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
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
        const defaultAdminPass = await bcrypt.hash(process.env.ADMIN_PASSWORD || "admin123", 10);
        const defaultAdminEmail = process.env.ADMIN_EMAIL || "admin@iti.local";

        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: "'SystemUsers'!A1",
          valueInputOption: "USER_ENTERED",
          requestBody: {
            values: [
              ["Email", "PasswordHash", "Role", "AssignedRounds", "ResetToken", "TokenExpiry", "Name", "Phone", "NationalId", "Avatar", "Theme", "AnimationsEnabled", "AccentColor"],
              [defaultAdminEmail, defaultAdminPass, "admin", "", "", "", "Administrator", "", "", "", "dark", "TRUE", "#E30613"]
            ]
          }
        });

        return [{
          email: defaultAdminEmail,
          passwordHash: defaultAdminPass,
          role: "admin",
          name: "Administrator",
          phone: "",
          nationalId: "",
          avatar: "",
          theme: "dark",
          animationsEnabled: true,
          accentColor: "#E30613",
          rowIndex: 1
        }];
      }
      throw error;
    }
    
    const rows = response.data.values || [];
    if (rows.length <= 1) return []; // Only headers or empty

    // One-time header migrations for sheets created before newer columns.
    const headerRow = rows[0].map((h: string) => String(h || "").trim());
    if (headerRow[6] !== "Name" || headerRow[7] !== "Phone" || headerRow[8] !== "NationalId" || headerRow[9] !== "Avatar") {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: "'SystemUsers'!G1:J1",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [["Name", "Phone", "NationalId", "Avatar"]] },
      });
    }
    if (headerRow[10] !== "Theme" || headerRow[11] !== "AnimationsEnabled" || headerRow[12] !== "AccentColor") {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: "'SystemUsers'!K1:M1",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [["Theme", "AnimationsEnabled", "AccentColor"]] },
      });
    }

    return rows.slice(1).map((row, index) => {
      const prefs = parseAppearancePrefs({ theme: row[10], animations: row[11], accent: row[12] });
      const rawNationalId = String(row[8] || "").trim().replace(/^'/, "");
      const decryptedNationalId = decryptNationalId(rawNationalId) ?? rawNationalId;
      return {
        email: row[0]?.toLowerCase().trim() || "",
        passwordHash: row[1] || "",
        role: row[2]?.toLowerCase().trim() || "coordinator",
        assignedRounds: row[3] ? row[3].split(',').map((s: string) => s.trim()).filter(Boolean) : undefined,
        resetToken: row[4] || "",
        tokenExpiry: row[5] || "",
        name: String(row[6] || "").trim(),
        // Strip the text-marker apostrophe if the API surfaces it.
        phone: String(row[7] || "").trim().replace(/^'/, ""),
        // Decrypted for in-app use; stored value may be encrypted (enc:v1:...).
        nationalId: decryptedNationalId,
        avatar: String(row[9] || "").trim(),
        theme: prefs.theme,
        animationsEnabled: prefs.animationsEnabled,
        accentColor: prefs.accentColor,
        rowIndex: index + 1, // +1 for skipping header row
      };
    }).filter(u => u.email);

  } catch (error) {
    console.error("Error getting system users:", error);
    return [];
  }
}
