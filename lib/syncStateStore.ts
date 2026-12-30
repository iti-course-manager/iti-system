/**
 * Per-tab sync bookkeeping (server-only). Records the last push/pull result
 * per Sheets tab so the DB Sync page can show what ran, when, and what
 * failed — instead of relying on ephemeral summaries.
 */

import { getCollection, saveDb } from "@/lib/db";
import { getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

export type SyncDirection = "push" | "pull";

export type SyncTabState = {
  id: string;
  tab: string;
  direction: SyncDirection;
  migrated: number;
  status: "ok" | "error";
  error?: string;
  finishedAt: string;
  lastSuccessAt?: string;
};

export function syncStateId(direction: SyncDirection, tab: string): string {
  return `${direction}:${tab}`;
}

/** Sanitize a sync error for storage/display (no secrets, bounded length). */
export function sanitizeSyncError(error: unknown): string | undefined {
  if (!error) return undefined;
  const text = error instanceof Error ? error.message : String(error);
  return text.trim().slice(0, 200) || undefined;
}

export async function recordSyncTabState(input: {
  tab: string;
  direction: SyncDirection;
  migrated: number;
  error?: string;
}): Promise<void> {
  try {
    const tab = String(input.tab || "").trim();
    if (!tab) return;
    const id = syncStateId(input.direction, tab);
    const now = new Date().toISOString();
    const error = sanitizeSyncError(input.error);

    if (pgDocumentsEnabled()) {
      const existing = await getDocument("sync_tab_state", id);
      const state: SyncTabState = {
        id,
        tab,
        direction: input.direction,
        migrated: Math.max(0, Math.trunc(Number(input.migrated) || 0)),
        status: error ? "error" : "ok",
        ...(error ? { error } : {}),
        finishedAt: now,
        lastSuccessAt: !error ? now : existing?.lastSuccessAt ? String(existing.lastSuccessAt) : undefined,
      };
      await upsertDocument("sync_tab_state", id, state as unknown as Record<string, unknown>);
      return;
    }

    const col = await getCollection("sync_tab_state");
    const existing = col.findOne({ id } as object) as Record<string, unknown> | null;
    const state: SyncTabState = {
      id,
      tab,
      direction: input.direction,
      migrated: Math.max(0, Math.trunc(Number(input.migrated) || 0)),
      status: error ? "error" : "ok",
      ...(error ? { error } : {}),
      finishedAt: now,
      lastSuccessAt: !error ? now : existing?.lastSuccessAt ? String(existing.lastSuccessAt) : undefined,
    };
    if (existing) Object.assign(existing, state);
    else col.insert(state as unknown as Record<string, unknown>);
    await saveDb();
  } catch (e) {
    console.error("sync state record failed:", e);
  }
}

export async function recordSyncSummary(
  direction: SyncDirection,
  summary: Record<string, { migrated: number; error?: string }>,
): Promise<void> {
  for (const [tab, result] of Object.entries(summary)) {
    await recordSyncTabState({ tab, direction, migrated: result.migrated, error: result.error });
  }
}

export async function listSyncTabState(): Promise<SyncTabState[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("sync_tab_state")
      : ((await getCollection("sync_tab_state")).find() as Record<string, unknown>[]);
    return docs
      .map((d) => ({
        id: String(d.id || ""),
        tab: String(d.tab || ""),
        direction: String(d.direction || "push") as SyncDirection,
        migrated: Number(d.migrated) || 0,
        status: String(d.status || "ok") as SyncTabState["status"],
        error: d.error ? String(d.error) : undefined,
        finishedAt: String(d.finishedAt || ""),
        lastSuccessAt: d.lastSuccessAt ? String(d.lastSuccessAt) : undefined,
      }))
      .filter((s) => s.id && s.tab)
      .sort((a, b) => a.direction.localeCompare(b.direction) || a.tab.localeCompare(b.tab));
  } catch {
    return [];
  }
}
