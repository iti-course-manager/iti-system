/**
 * Server-only dynamic role definitions (DB collection `role_definitions`).
 * Built-in roles are seeded once and cannot be deleted; their default
 * permissions live in lib/permissions.ts and DB edits only apply to
 * custom roles + explicit builtin overrides stored here.
 */

import { getCollection, saveDb } from "@/lib/db";
import { deleteDocument, getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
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
  if (pgDocumentsEnabled()) {
    const existing = await listDocuments("role_definitions");
    const byCode = new Set(existing.map((d) => String(d.code || "").trim().toLowerCase()).filter(Boolean));
    for (const code of BUILTIN_ROLE_CODES) {
      if (byCode.has(code)) continue;
      const now = nowIso();
      await upsertDocument("role_definitions", code, {
        code,
        name: code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        description: code === "system_admin" ? "Full system & governance access" : "",
        isSystem: true,
        permissions: DEFAULT_ROLE_PERMISSIONS[code] ?? [],
        createdAt: now,
        updatedAt: now,
      });
    }
    return;
  }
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
  if (pgDocumentsEnabled()) {
    return (await listDocuments("role_definitions"))
      .map(docToDef)
      .filter((d): d is RoleDefinition => Boolean(d))
      .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.code.localeCompare(b.code));
  }
  const col = await getCollection("role_definitions");
  return (col.find() as Record<string, unknown>[])
    .map(docToDef)
    .filter((d): d is RoleDefinition => Boolean(d))
    .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.code.localeCompare(b.code));
}

export async function getRoleDefinition(code: string): Promise<RoleDefinition | null> {
  const clean = String(code || "").trim().toLowerCase();
  if (!clean) return null;
  if (pgDocumentsEnabled()) {
    const doc = await getDocument("role_definitions", clean);
    return doc ? docToDef(doc) : null;
  }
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
  const now = nowIso();
  const doc = {
    code,
    name,
    description: String(input.description || "").slice(0, 240),
    isSystem: false,
    permissions: normalizePermissionKeys(input.permissions),
    createdAt: now,
    updatedAt: now,
  };
  if (pgDocumentsEnabled()) {
    const existing = (await listDocuments("role_definitions")).find((d) => String(d.code || "") === code);
    if (existing) return { success: false, error: "A role with this code already exists." };
    await upsertDocument("role_definitions", code, doc);
    return { success: true };
  }
  const col = await getCollection("role_definitions");
  if (col.findOne({ code } as object)) return { success: false, error: "A role with this code already exists." };
  col.insert(doc);
  await saveDb();
  return { success: true };
}

export async function updateRoleDefinition(
  code: string,
  patch: { name?: string; description?: string; permissions?: PermissionKey[] },
): Promise<{ success: boolean; error?: string }> {
  const clean = String(code || "").trim().toLowerCase();
  const isBuiltin = (BUILTIN_ROLE_CODES as readonly string[]).includes(clean);
  const isSystemAdminRole = clean === "system_admin";
  if (pgDocumentsEnabled()) {
    const doc = (await listDocuments("role_definitions")).find((d) => String(d.code || "") === clean) as Record<string, unknown> | undefined;
    if (!doc) return { success: false, error: "Role not found." };
    if (isSystemAdminRole && patch.permissions !== undefined) {
      return { success: false, error: "System admin role permissions cannot be modified." };
    }
    if (patch.name !== undefined) doc.name = String(patch.name).trim().slice(0, 80) || String(doc.name);
    if (patch.description !== undefined) doc.description = String(patch.description).slice(0, 240);
    if (patch.permissions !== undefined) {
      doc.permissions = normalizePermissionKeys(patch.permissions);
    }
    doc.updatedAt = nowIso();
    await upsertDocument("role_definitions", clean, doc);
    if (patch.permissions !== undefined) {
      if (!isBuiltin) {
        const users = await listDocuments("users");
        for (const u of users.filter((d) => String(d.customRoleCode || "") === clean)) {
          await upsertDocument("users", String(u.email || "").toLowerCase().trim(), { ...u, customPermissions: normalizePermissionKeys(patch.permissions) });
        }
      }
      const { invalidateUsersCache } = await import("@/lib/users");
      invalidateUsersCache();
    }
    return { success: true };
  }
  const col = await getCollection("role_definitions");
  const doc = col.findOne({ code: clean } as object) as Record<string, unknown> | null;
  if (!doc) return { success: false, error: "Role not found." };
  if (isSystemAdminRole && patch.permissions !== undefined) {
    return { success: false, error: "System admin role permissions cannot be modified." };
  }
  if (patch.name !== undefined) doc.name = String(patch.name).trim().slice(0, 80) || String(doc.name);
  if (patch.description !== undefined) doc.description = String(patch.description).slice(0, 240);
  if (patch.permissions !== undefined) {
    doc.permissions = normalizePermissionKeys(patch.permissions);
  }
  doc.updatedAt = nowIso();
  await saveDb();
  // Refresh permission snapshots on holder user docs (custom roles only).
  if (patch.permissions !== undefined) {
    if (!isBuiltin) {
      const users = await getCollection("users");
      for (const u of users.find({ customRoleCode: clean } as object) as Record<string, unknown>[]) {
        u.customPermissions = normalizePermissionKeys(patch.permissions);
      }
      await saveDb();
    }
    const { invalidateUsersCache } = await import("@/lib/users");
    invalidateUsersCache();
  }
  return { success: true };
}

export async function deleteRoleDefinition(code: string): Promise<{ success: boolean; error?: string }> {
  const clean = String(code || "").trim().toLowerCase();
  if ((BUILTIN_ROLE_CODES as readonly string[]).includes(clean)) {
    return { success: false, error: "System roles cannot be deleted." };
  }
  if (pgDocumentsEnabled()) {
    const doc = (await listDocuments("role_definitions")).find((d) => String(d.code || "") === clean);
    if (!doc) return { success: false, error: "Role not found." };
    await deleteDocument("role_definitions", clean);
    const users = await listDocuments("users");
    for (const u of users.filter((d) => String(d.customRoleCode || "") === clean)) {
      await upsertDocument("users", String(u.email || "").toLowerCase().trim(), { ...u, customRoleCode: null, customPermissions: [] });
    }
    const { invalidateUsersCache } = await import("@/lib/users");
    invalidateUsersCache();
    return { success: true };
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
  const { invalidateUsersCache } = await import("@/lib/users");
  invalidateUsersCache();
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
  let customPermissions: PermissionKey[] = [];
  if (cleanCode) {
    const def = await getRoleDefinition(cleanCode);
    if (!def) return { success: false, error: "Role not found." };
    if (def.isSystem || (BUILTIN_ROLE_CODES as readonly string[]).includes(cleanCode)) {
      return { success: false, error: "Built-in system roles cannot be assigned as custom roles." };
    }
    customPermissions = def.permissions;
  }
  if (pgDocumentsEnabled()) {
    const users = await listDocuments("users");
    const doc = users.find((d) => String(d.email || "").toLowerCase().trim() === cleanEmail);
    if (!doc) return { success: false, error: "User not found in DB." };
    await upsertDocument("users", cleanEmail, { ...doc, customRoleCode: cleanCode, customPermissions });
  } else {
    const users = await getCollection("users");
    const doc = users.findOne({ email: cleanEmail } as object) as Record<string, unknown> | null;
    if (!doc) return { success: false, error: "User not found in DB." };
    // Never demote/clear the only system_admin via custom-role assignment paths:
    // custom grants are additive, so base role is untouched — still guard the last
    // system_admin from any future role-field edits by refusing code="system_admin"
    // reassignment of non-system users is fine (grants only).
    doc.customRoleCode = cleanCode;
    doc.customPermissions = customPermissions;
    await saveDb();
  }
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
        requestBody: { values: [[cleanCode || "", JSON.stringify(customPermissions)]] },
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
