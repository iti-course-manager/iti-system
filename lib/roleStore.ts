/**
 * Server-only dynamic role definitions (DB collection `role_definitions`).
 * Built-in roles are seeded once and cannot be deleted; their default
 * permissions live in lib/permissions.ts and DB edits only apply to
 * custom roles + explicit builtin overrides stored here.
 */

import { getCollection, saveDb } from "@/lib/db";
import {
  BUILTIN_ROLE_CODES,
  DEFAULT_ROLE_PERMISSIONS,
  normalizePermissionKeys,
  type PermissionKey,
  type RoleDefinition,
} from "@/lib/permissions";

const nowIso = () => new Date().toISOString();

function docToDef(doc: Record<string, unknown>): RoleDefinition | null {
  const code = String(doc.code || "").trim().toLowerCase();
  if (!code) return null;
  return {
    code,
    name: String(doc.name || code),
    description: String(doc.description || ""),
    isSystem: Boolean(doc.isSystem),
    permissions: normalizePermissionKeys(doc.permissions),
    createdAt: String(doc.createdAt || ""),
    updatedAt: String(doc.updatedAt || ""),
  };
}

export async function ensureRoleDefaults(): Promise<void> {
  const col = await getCollection("role_definitions");
  let changed = false;
  for (const code of BUILTIN_ROLE_CODES) {
    const existing = col.findOne({ code } as object);
    if (!existing) {
      const now = nowIso();
      col.insert({
        code,
        name: code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        description: code === "system_admin" ? "Full system & governance access" : "",
        isSystem: true,
        permissions: DEFAULT_ROLE_PERMISSIONS[code] ?? [],
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    }
  }
  if (changed) await saveDb();
}

export async function listRoleDefinitions(): Promise<RoleDefinition[]> {
  await ensureRoleDefaults();
  const col = await getCollection("role_definitions");
  return (col.find() as Record<string, unknown>[])
    .map(docToDef)
    .filter((d): d is RoleDefinition => Boolean(d))
    .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.code.localeCompare(b.code));
}

export async function getRoleDefinition(code: string): Promise<RoleDefinition | null> {
  const clean = String(code || "").trim().toLowerCase();
  if (!clean) return null;
  const col = await getCollection("role_definitions");
  const doc = col.findOne({ code: clean } as object) as Record<string, unknown> | null;
  return doc ? docToDef(doc) : null;
}

export async function createRoleDefinition(input: {
  code: string;
  name: string;
  description?: string;
  permissions: PermissionKey[];
}): Promise<{ success: boolean; error?: string }> {
  const code = String(input.code || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
  const name = String(input.name || "").trim().slice(0, 80);
  if (!code || !name) return { success: false, error: "Role code and name are required." };
  if ((BUILTIN_ROLE_CODES as readonly string[]).includes(code)) {
    return { success: false, error: "Code is reserved for a built-in role." };
  }
  const col = await getCollection("role_definitions");
  if (col.findOne({ code } as object)) return { success: false, error: "A role with this code already exists." };
  const now = nowIso();
  col.insert({
    code,
    name,
    description: String(input.description || "").slice(0, 240),
    isSystem: false,
    permissions: normalizePermissionKeys(input.permissions),
    createdAt: now,
    updatedAt: now,
  });
  await saveDb();
  return { success: true };
}

export async function updateRoleDefinition(
  code: string,
  patch: { name?: string; description?: string; permissions?: PermissionKey[] },
): Promise<{ success: boolean; error?: string }> {
  const clean = String(code || "").trim().toLowerCase();
  const col = await getCollection("role_definitions");
  const doc = col.findOne({ code: clean } as object) as Record<string, unknown> | null;
  if (!doc) return { success: false, error: "Role not found." };
  if (patch.name !== undefined) doc.name = String(patch.name).trim().slice(0, 80) || String(doc.name);
  if (patch.description !== undefined) doc.description = String(patch.description).slice(0, 240);
  // system_admin permissions are immutable (always all-equivalent at resolve time).
  if (clean !== "system_admin" && patch.permissions !== undefined) {
    doc.permissions = normalizePermissionKeys(patch.permissions);
  }
  doc.updatedAt = nowIso();
  await saveDb();
  // Refresh permission snapshots on holder user docs.
  if (patch.permissions !== undefined && clean !== "system_admin") {
    const users = await getCollection("users");
    for (const u of users.find({ customRoleCode: clean } as object) as Record<string, unknown>[]) {
      u.customPermissions = normalizePermissionKeys(patch.permissions);
    }
    await saveDb();
  }
  return { success: true };
}

export async function deleteRoleDefinition(code: string): Promise<{ success: boolean; error?: string }> {
  const clean = String(code || "").trim().toLowerCase();
  if ((BUILTIN_ROLE_CODES as readonly string[]).includes(clean)) {
    return { success: false, error: "System roles cannot be deleted." };
  }
  const col = await getCollection("role_definitions");
  const doc = col.findOne({ code: clean } as object) as Record<string, unknown> | null;
  if (!doc) return { success: false, error: "Role not found." };
  col.remove(doc);
  // Unassign from users (DB).
  const users = await getCollection("users");
  for (const u of users.find({ customRoleCode: clean } as object) as Record<string, unknown>[]) {
    u.customRoleCode = null;
    u.customPermissions = [];
  }
  await saveDb();
  return { success: true };
}

/** Custom-grant permissions for a role code (empty when none/unassigned). */
export async function customPermissionsForRoleCode(code: string | null | undefined): Promise<PermissionKey[]> {
  if (!code) return [];
  const def = await getRoleDefinition(code);
  return def?.permissions ?? [];
}

/** Assign/clear a user's custom role (DB primary; Sheets best-effort via live row). */
export async function assignCustomRoleToUser(
  email: string,
  customRoleCode: string | null,
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) return { success: false, error: "Email is required." };
  const cleanCode = customRoleCode ? String(customRoleCode).trim().toLowerCase() : null;
  if (cleanCode) {
    const def = await getRoleDefinition(cleanCode);
    if (!def) return { success: false, error: "Role not found." };
  }
  const users = await getCollection("users");
  const doc = users.findOne({ email: cleanEmail } as object) as Record<string, unknown> | null;
  if (!doc) return { success: false, error: "User not found in DB." };
  // Never demote/clear the only system_admin via custom-role assignment paths:
  // custom grants are additive, so base role is untouched — still guard the last
  // system_admin from any future role-field edits by refusing code="system_admin"
  // reassignment of non-system users is fine (grants only).
  doc.customRoleCode = cleanCode;
  doc.customPermissions = cleanCode ? (await getRoleDefinition(cleanCode))?.permissions ?? [] : [];
  await saveDb();
  // Sheets backup best-effort (columns N:O).
  try {
    const { findLiveSystemUserRow, invalidateUsersCache } = await import("@/lib/users");
    const { getAuthClient, getSettingsSpreadsheetId } = await import("@/lib/googleSheets");
    const live = await findLiveSystemUserRow(cleanEmail);
    if (live && live.sheetRow >= 2) {
      const sheets = await getAuthClient();
      await sheets.spreadsheets.values.update({
        spreadsheetId: getSettingsSpreadsheetId(),
        range: `'SystemUsers'!N${live.sheetRow}:O${live.sheetRow}`,
        valueInputOption: "RAW",
        requestBody: { values: [[cleanCode || "", JSON.stringify(doc.customPermissions)]] },
      });
    }
    invalidateUsersCache();
  } catch (e) {
    console.error("Custom role Sheets backup failed (saved in DB):", e);
    try {
      const { invalidateUsersCache } = await import("@/lib/users");
      invalidateUsersCache();
    } catch {}
  }
  return { success: true };
}
