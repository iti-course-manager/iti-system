import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { parseAppearancePrefs } from "@/lib/appearance";
import { decryptNationalId, encryptNationalId, isEncryptedNationalId } from "@/lib/nationalIdSecurity";
import { getDb, saveDb, getCollection } from "@/lib/db";
import { deleteDocument, getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { cache } from "react";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

import type { SystemUser } from "@/lib/userProfile";
import { resolveEffectivePermissions } from "@/lib/permissions";

export type { SystemUser };

/**
 * Canonical SystemUsers tab headers. D/E/F hold data (AssignedRounds,
 * ResetToken, TokenExpiry) but their header cells are blank.
 */
export const SYSTEM_USERS_HEADERS: string[] = [
  "Email",
  "PasswordHash",
  "Role",
  "",
  "",
  "",
  "Name",
  "Phone",
  "NationalId",
  "Avatar",
  "Theme",
  "AnimationsEnabled",
  "AccentColor",
  "CustomRoleCode",
  "CustomPermissionsJSON",
];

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

/**
 * Bypasses usersCache and reads the live SystemUsers tab so callers about to
 * write to a specific row never target a stale rowIndex after concurrent adds/deletes.
 */
export async function findLiveSystemUserRow(
  email: string,
): Promise<{ user: SystemUser; sheetRow: number } | null> {
  const target = email.toLowerCase().trim();
  if (!target) return null;
  const users = await fetchSystemUsers(true);
  const user = users.find((u) => u.email === target);
  if (!user) return null;
  return { user, sheetRow: user.rowIndex + 1 };
}

export async function getLiveSystemUsers(): Promise<SystemUser[]> {
  return fetchSystemUsers(true);
}

export const getSystemUsers = cache(async (): Promise<SystemUser[]> => {
  if (!pgDocumentsEnabled() && usersCache && Date.now() - usersCache.ts < usersCacheTtlMs) return usersCache.data;
  // DB-primary: serve the users collection when populated; fall back to the
  // Sheets SystemUsers tab only on an empty DB (first run / after restore),
  // then populate the DB from what Sheets returned.
  const fromDb = await getSystemUsersFromDb().catch(() => [] as SystemUser[]);
  if (fromDb.length > 0) {
    usersCache = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  const users = await fetchSystemUsers();
  if (users.length > 0) {
    usersCache = { data: users, ts: Date.now() };
    void migrateUsersFromSheetsToDb().catch((e) =>
      console.error("Failed to populate users DB from Sheets:", e),
    );
  }
  return users;
});

async function fetchSystemUsers(throwOnError = false): Promise<SystemUser[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch (error) {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    if (throwOnError) throw error;
    return [];
  }

  try {
    const sheets = await getAuthClient();
    
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: "'SystemUsers'!A:O"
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
        // Add headers and initial admin user — never fall back to a hardcoded weak password.
        const initialPlainPassword =
          process.env.ADMIN_PASSWORD || randomBytes(18).toString("base64url");
        if (!process.env.ADMIN_PASSWORD) {
          console.warn(
            "[SystemUsers] ADMIN_PASSWORD not set; generated a one-time bootstrap admin password. Set ADMIN_PASSWORD in .env.local or reset via SystemUsers.",
          );
        }
        const defaultAdminPass = await bcrypt.hash(initialPlainPassword, 10);
        const defaultAdminEmail = process.env.ADMIN_EMAIL || "admin@iti.local";

        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: "'SystemUsers'!A1",
          valueInputOption: "USER_ENTERED",
          requestBody: {
            values: [
              SYSTEM_USERS_HEADERS,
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
      const decryptedNationalId = isEncryptedNationalId(rawNationalId)
        ? (decryptNationalId(rawNationalId) ?? "")
        : rawNationalId;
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
        customRoleCode: String(row[13] || "").trim().toLowerCase() || null,
        customPermissions: (() => {
          try {
            const parsed = JSON.parse(String(row[14] || "[]"));
            return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
          } catch {
            return [];
          }
        })(),
        rowIndex: index + 1, // +1 for skipping header row
      };
    }).filter(u => u.email);

  } catch (error) {
    console.error("Error getting system users:", error);
    if (throwOnError) throw error;
    return [];
  }
}

/** Map a DB user document to the SystemUser type. */
function dbUserToSystemUser(doc: Record<string, unknown>): SystemUser {
  const rawNationalId = String(doc.nationalId || "").trim();
  const decryptedNationalId = isEncryptedNationalId(rawNationalId)
    ? (decryptNationalId(rawNationalId) ?? "")
    : rawNationalId;
  const customRoleCode = String(doc.customRoleCode || "").trim().toLowerCase() || null;
  const customPermissions = Array.isArray(doc.customPermissions)
    ? (doc.customPermissions as unknown[]).map((x) => String(x)).filter(Boolean)
    : [];
  const role = String(doc.role || "coordinator") as SystemUser["role"];
  return {
    email: String(doc.email || "").toLowerCase().trim(),
    passwordHash: String(doc.passwordHash || ""),
    role,
    assignedRounds: Array.isArray(doc.assignedRounds)
      ? (doc.assignedRounds as string[])
      : String(doc.assignedRounds || "").split(",").map((s) => s.trim()).filter(Boolean),
    resetToken: String(doc.resetToken || ""),
    tokenExpiry: String(doc.tokenExpiry || ""),
    name: String(doc.name || ""),
    phone: String(doc.phone || ""),
    nationalId: decryptedNationalId,
    avatar: String(doc.avatar || ""),
    theme: String(doc.theme || "dark"),
    animationsEnabled: Boolean(doc.animationsEnabled !== undefined ? doc.animationsEnabled : true),
    accentColor: String(doc.accentColor || "#E30613"),
    customRoleCode,
    customPermissions,
    permissions: resolveEffectivePermissions({ role, customPermissions }),
    sessionVersion: Number(doc.sessionVersion ?? 0) || 0,
    // Migrated users carry their sheet rowIndex; DB-created users have -1.
    rowIndex: Number(doc.rowIndex ?? -1),
  };
}

/**
 * Read all users from the DB `users` collection. Falls back to an empty
 * array if the collection doesn't exist yet (before migration runs).
 */
export async function getSystemUsersFromDb(): Promise<SystemUser[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("users")
      : ((await getDb()).getCollection("users").find() as Record<string, unknown>[]);
    // DB-primary ordering: explicit reorder sets rowIndex; migrated rows keep
    // sheet order. Users without an order (rowIndex -1) sort last by email.
    docs.sort((a, b) => {
      const ra = Number(a.rowIndex ?? -1);
      const rb = Number(b.rowIndex ?? -1);
      const ka = ra >= 1 ? ra : Number.MAX_SAFE_INTEGER;
      const kb = rb >= 1 ? rb : Number.MAX_SAFE_INTEGER;
      if (ka !== kb) return ka - kb;
      return String(a.email || "").localeCompare(String(b.email || ""));
    });
    return docs.map(dbUserToSystemUser);
  } catch (error) {
    console.error("Error getting system users from DB:", error);
    return [];
  }
}

/**
 * Read a single user from the DB `users` collection by email.
 */
export async function getSystemUserFromDb(email: string): Promise<SystemUser | null> {
  try {
    const key = String(email || "").toLowerCase().trim();
    if (!key) return null;
    const doc = pgDocumentsEnabled()
      ? await getDocument("users", key)
      : (((await getDb()).getCollection("users").findOne({ email: key } as never) as Record<string, unknown> | null) ?? null);
    return doc ? dbUserToSystemUser(doc) : null;
  } catch (error) {
    console.error("Error getting system user from DB:", error);
    return null;
  }
}

/**
 * Insert or update a user in the DB `users` collection. Also persists to disk.
 */
export async function upsertSystemUserInDb(user: SystemUser): Promise<void> {
  try {
    const email = String(user.email || "").toLowerCase().trim();
    const existing = pgDocumentsEnabled()
      ? await getDocument("users", email)
      : (((await getCollection("users")).findOne({ email } as never) as Record<string, unknown> | null) ?? null);
    const doc: Record<string, unknown> = {
      email,
      passwordHash: user.passwordHash,
      role: user.role,
      assignedRounds: user.assignedRounds ?? [],
      resetToken: user.resetToken ?? "",
      tokenExpiry: user.tokenExpiry ?? "",
      name: user.name,
      phone: user.phone,
      nationalId: user.nationalId ? encryptNationalId(user.nationalId) : "",
      avatar: user.avatar,
      theme: user.theme,
      animationsEnabled: user.animationsEnabled,
      accentColor: user.accentColor,
      customRoleCode: user.customRoleCode ?? (existing?.customRoleCode as string | undefined) ?? null,
      customPermissions:
        user.customPermissions ??
        ((existing?.customPermissions as string[] | undefined) ?? []),
      sessionVersion: Number(user.sessionVersion ?? existing?.sessionVersion ?? 0) || 0,
      // Preserve DB ordering on updates; only explicit reorder/migration sets it.
      rowIndex: existing ? Number((existing as Record<string, unknown>).rowIndex ?? -1) : -1,
    };
    if (pgDocumentsEnabled()) {
      await upsertDocument("users", email, doc);
      return;
    }
    const col = await getCollection("users");
    if (existing) {
      col.update({ ...existing, ...doc });
    } else {
      col.insert(doc);
    }
    await saveDb();
  } catch (error) {
    console.error("Error upserting system user in DB:", error);
    throw error;
  }
}

/**
 * Delete a user from the DB `users` collection by email.
 */
export async function deleteSystemUserFromDb(email: string): Promise<void> {
  try {
    const emailKey = String(email || "").toLowerCase().trim();
    if (!emailKey) return;
    if (pgDocumentsEnabled()) {
      await deleteDocument("users", emailKey);
      return;
    }
    const db = await getDb();
    const col = db.getCollection("users");
    col.findAndRemove({ email: emailKey } as never);
    await saveDb();
  } catch (error) {
    console.error("Error deleting system user from DB:", error);
    throw error;
  }
}

/**
 * One-time migration: copy all users from the Sheets `SystemUsers` tab into
 * the DB `users` collection. Idempotent — upserts by email, so re-running is
 * safe. Returns the number of users migrated.
 */
export async function migrateUsersFromSheetsToDb(): Promise<number> {
  const sheetUsers = await fetchSystemUsers(true);
  const keepEmails = new Set(sheetUsers.map((u) => u.email.toLowerCase().trim()));
  let count = 0;

  if (pgDocumentsEnabled()) {
    for (const user of sheetUsers) {
      const emailKey = user.email.toLowerCase().trim();
      const existing = await getDocument("users", emailKey);
      const doc = {
        ...(existing ?? {}),
        ...user,
        email: emailKey,
        nationalId: user.nationalId ? encryptNationalId(user.nationalId) : "",
        assignedRounds: Array.isArray(user.assignedRounds) ? user.assignedRounds : [],
      };
      await upsertDocument("users", emailKey, doc as Record<string, unknown>);
      count++;
    }
    if (sheetUsers.length > 0) {
      const allDocs = await listDocuments("users");
      for (const d of allDocs) {
        const em = String(d.email || "").toLowerCase().trim();
        if (em && !keepEmails.has(em)) await deleteDocument("users", em);
      }
    }
    return count;
  }

  const db = await getDb();
  const col = db.getCollection("users");
  for (const user of sheetUsers) {
    const emailKey = user.email.toLowerCase().trim();
    const existing = col.findOne({ email: emailKey } as never);
    const doc = {
      ...user,
      email: emailKey,
      nationalId: user.nationalId ? encryptNationalId(user.nationalId) : "",
      assignedRounds: Array.isArray(user.assignedRounds) ? user.assignedRounds : [],
    };
    if (existing) col.update({ ...existing, ...doc });
    else col.insert(doc);
    count++;
  }
  if (sheetUsers.length > 0) {
    const allDocs = col.find() as { email?: string }[];
    for (const d of allDocs) {
      const em = String(d.email || "").toLowerCase().trim();
      if (em && !keepEmails.has(em)) col.findAndRemove({ email: em } as never);
    }
  }
  await saveDb();
  return count;
}

/**
 * Persist a manual user order in the DB (rowIndex = display position).
 * The Sheets backup is rewritten by the caller (best-effort).
 */
export async function reorderSystemUsersInDb(orderedEmails: string[]): Promise<void> {
  if (pgDocumentsEnabled()) {
    for (let i = 0; i < orderedEmails.length; i++) {
      const email = String(orderedEmails[i] || "").toLowerCase().trim();
      if (!email) continue;
      const existing = await getDocument("users", email);
      if (existing) await upsertDocument("users", email, { ...existing, rowIndex: i + 1 });
    }
    return;
  }
  const db = await getDb();
  const col = db.getCollection("users");
  orderedEmails.forEach((rawEmail, i) => {
    const email = String(rawEmail || "").toLowerCase().trim();
    const existing = col.findOne({ email } as never) as Record<string, unknown> | null;
    if (existing) col.update({ ...existing, rowIndex: i + 1 });
  });
  await saveDb();
}

