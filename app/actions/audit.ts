"use server";

import { getRequiredSession } from "@/lib/session";
import { logActivity } from "@/lib/activityLogStore";

const ALLOWED_KINDS = new Set([
  "report-pdf",
  "report-csv",
  "excel",
  "csv",
  "snapshot",
  "other",
]);

/**
 * Best-effort download audit for client-side export buttons. The actor is
 * always derived from the server session (never trusted from the client);
 * `kind` is whitelisted and `label` is truncated.
 */
export async function logDownloadAction(
  kind: string,
  label: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    const session = await getRequiredSession();
    const actor = String(session.user.email || "").trim();
    if (!actor) return;
    const safeKind = ALLOWED_KINDS.has(kind) ? kind : "other";
    const safeLabel = String(label || "").replace(/\s+/g, " ").slice(0, 120);
    await logActivity({
      actor,
      action: "download",
      round: "",
      detail: safeLabel ? `${safeKind}: ${safeLabel}` : safeKind,
      objectType: "export",
      objectId: safeLabel,
      metadata: { kind: safeKind, ...(metadata || {}) },
    });
  } catch {
    // Audit must never block or fail the download itself.
  }
}
