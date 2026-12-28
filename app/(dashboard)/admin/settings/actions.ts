"use server";

import { getRequiredSession } from "@/lib/session";
import { logActivity } from "@/lib/activityLogStore";
import {
  getEnvFieldStates,
  getStaleKeys,
  saveEnvSettings,
  type FieldState,
} from "@/lib/envSettings";
import { normalizeSiteSettings, type SiteSettings } from "@/lib/siteSettings";
import { upsertSiteSettings } from "@/lib/siteSettingsStore";
import { hasPermission } from "@/lib/permissions";

async function requireSystemAdmin() {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") throw new Error("Unauthorized");
  return session;
}

export async function getEnvSettingsAction(): Promise<{
  success: boolean;
  fields?: FieldState[];
  staleKeys?: string[];
  isProduction?: boolean;
  error?: string;
}> {
  try {
    await requireSystemAdmin();
    const [fields, staleKeys] = await Promise.all([getEnvFieldStates(), getStaleKeys()]);
    return { success: true, fields, staleKeys, isProduction: process.env.NODE_ENV === "production" };
  } catch (error: unknown) {
    console.error("Get env settings error:", error);
    return { success: false, error: "Failed to load settings" };
  }
}

export async function saveEnvSettingsAction(input: Record<string, string>) {
  try {
    await requireSystemAdmin();
    const result = await saveEnvSettings(input);
    if (!result.success) {
      return {
        success: false as const,
        errors: result.errors,
        error: result.error || "Validation failed",
      };
    }
    const staleKeys = await getStaleKeys();
    try { const s = await getRequiredSession(); await logActivity({ actor: s.user.email || "", action: "system-change", round: "", detail: `Updated env settings (${result.updated.length} keys)` }); } catch {}
    return { success: true as const, updated: result.updated, staleKeys };
  } catch (error: unknown) {
    console.error("Save env settings error:", error);
    return { success: false as const, errors: {}, error: "Failed to save settings" };
  }
}

/**
 * Restarts the dev server so saved env changes take effect. Disabled in
 * production (there a redeploy is the restart). Spawns a detached
 * `npm run dev` that starts after this process exits, freeing the port.
 * If the site doesn't come back in ~20s, run `npm run dev` manually.
 */
export async function restartServerAction(): Promise<{ success: boolean; error?: string }> {
  try {
    await requireSystemAdmin();
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_SETTINGS_RESTART !== "true") {
      return { success: false, error: "Restart is disabled in production." };
    }
    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "Restart is disabled in production — redeploy instead" };
    }
    const { spawn } = await import("node:child_process");
    // Delayed start lets this process exit (and free the port) first.
    const child = spawn("cmd.exe", ["/c", "timeout /t 3 /nobreak >nul & npm run dev"], {
      cwd: process.cwd(),
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    // Only exit once the child actually spawned — a spawn failure (missing
    // cmd/npm) must never kill the good server.
    let exited = false;
    child.on("error", (err) => console.error("Restart spawn failed:", err));
    child.on("spawn", () => {
      if (exited) return;
      exited = true;
      setTimeout(() => process.exit(0), 1500);
    });
    try { const s = await getRequiredSession(); await logActivity({ actor: s.user.email || "", action: "system-change", round: "", detail: "Restarted dev server from settings" }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Restart server error:", error);
    return { success: false, error: "Failed to restart — run npm run dev manually" };
  }
}

/** Save branch/business site settings (admin/system_admin or manage_site_settings grant). */
export async function saveSiteSettingsAction(
  input: Partial<SiteSettings>,
): Promise<{ success: boolean; error?: string; settings?: SiteSettings }> {
  try {
    const session = await getRequiredSession();
    const user = session.user;
    if (user.role !== "system_admin" && !hasPermission(user, "manage_site_settings")) {
      return { success: false, error: "Unauthorized" };
    }
    const clean = normalizeSiteSettings(input);
    const saved = await upsertSiteSettings(clean, user.email || "");
    try {
      await logActivity({
        actor: user.email || "",
        action: "system-change",
        round: "",
        detail: `Updated site settings (admissions ${saved.admissionsOpen ? "open" : "paused"})`,
        objectType: "site_settings",
        objectId: "singleton",
        metadata: { admissionsOpen: saved.admissionsOpen },
      });
    } catch {}
    return { success: true, settings: saved };
  } catch (error: unknown) {
    console.error("Save site settings error:", error);
    return { success: false, error: "Failed to save site settings" };
  }
}
