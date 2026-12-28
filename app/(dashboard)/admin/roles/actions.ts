"use server";

import { revalidatePath } from "next/cache";
import { getRequiredSession } from "@/lib/session";
import { logActivity } from "@/lib/activityLogStore";
import { hasPermission, normalizePermissionKeys, type PermissionKey } from "@/lib/permissions";
import {
  assignCustomRoleToUser,
  createRoleDefinition,
  deleteRoleDefinition,
  updateRoleDefinition,
} from "@/lib/roleStore";

/** Role administration: system_admin, or a user granted manage_roles. */
async function requireRoleManager() {
  const session = await getRequiredSession();
  const user = session.user;
  if (user.role !== "system_admin" && !hasPermission(user, "manage_roles")) return null;
  return session;
}

export async function createRoleAction(input: {
  code: string;
  name: string;
  description?: string;
  permissions: PermissionKey[];
}) {
  const session = await requireRoleManager();
  if (!session) return { success: false, error: "Unauthorized" };
  const result = await createRoleDefinition({
    code: input.code,
    name: input.name,
    description: input.description,
    permissions: normalizePermissionKeys(input.permissions),
  });
  if (result.success) {
    revalidatePath("/admin/roles");
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Created custom role: ${String(input.code || "").trim().toLowerCase()}`,
        objectType: "role_definition",
        objectId: String(input.code || "").trim().toLowerCase(),
        metadata: { permissions: normalizePermissionKeys(input.permissions).join(",") },
      });
    } catch {}
  }
  return result;
}

export async function updateRoleAction(input: {
  code: string;
  name?: string;
  description?: string;
  permissions: PermissionKey[];
}) {
  const session = await requireRoleManager();
  if (!session) return { success: false, error: "Unauthorized" };
  const result = await updateRoleDefinition(String(input.code || "").trim().toLowerCase(), {
    name: input.name,
    description: input.description,
    permissions: normalizePermissionKeys(input.permissions),
  });
  if (result.success) {
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Updated role permissions: ${String(input.code || "").trim().toLowerCase()}`,
        objectType: "role_definition",
        objectId: String(input.code || "").trim().toLowerCase(),
        metadata: { permissions: normalizePermissionKeys(input.permissions).join(",") },
      });
    } catch {}
  }
  return result;
}

export async function deleteRoleAction(code: string) {
  const session = await requireRoleManager();
  if (!session) return { success: false, error: "Unauthorized" };
  const result = await deleteRoleDefinition(code);
  if (result.success) {
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Deleted custom role: ${String(code || "").trim().toLowerCase()}`,
        objectType: "role_definition",
        objectId: String(code || "").trim().toLowerCase(),
      });
    } catch {}
  }
  return result;
}

export async function assignCustomRoleAction(input: { email: string; customRoleCode: string | null }) {
  const session = await requireRoleManager();
  if (!session) return { success: false, error: "Unauthorized" };
  const result = await assignCustomRoleToUser(input.email, input.customRoleCode || null);
  if (result.success) {
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Assigned custom role ${input.customRoleCode || "(none)"} to ${String(input.email || "").trim().toLowerCase()}`,
        objectType: "user",
        objectId: String(input.email || "").trim().toLowerCase(),
        metadata: { customRoleCode: input.customRoleCode || "none" },
      });
    } catch {}
  }
  return result;
}
