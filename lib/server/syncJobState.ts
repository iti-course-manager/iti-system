import { getDrizzleDb } from "@/lib/server/db/client";
import { postgresEnabled } from "@/lib/server/config";
import { syncJobState } from "@/lib/server/db/schema";
import { getCollection, saveDb } from "@/lib/db";

type SyncJobPatch = {
  lockedBy?: string | null;
  lockedUntil?: Date | null;
  lastRunAt?: Date | null;
  lastSuccessAt?: Date | null;
  lastError?: string | null;
  payload?: Record<string, unknown>;
};

function pgEnabled() {
  return postgresEnabled() && Boolean(getDrizzleDb());
}

export async function recordSyncJobState(name: string, patch: SyncJobPatch): Promise<void> {
  if (pgEnabled()) {
    const db = getDrizzleDb()!;
    await db
      .insert(syncJobState)
      .values({
        name,
        lockedBy: patch.lockedBy ?? null,
        lockedUntil: patch.lockedUntil ?? null,
        lastRunAt: patch.lastRunAt ?? null,
        lastSuccessAt: patch.lastSuccessAt ?? null,
        lastError: patch.lastError ?? null,
        payload: patch.payload ?? {},
      })
      .onConflictDoUpdate({
        target: syncJobState.name,
        set: {
          ...(patch.lockedBy !== undefined ? { lockedBy: patch.lockedBy } : {}),
          ...(patch.lockedUntil !== undefined ? { lockedUntil: patch.lockedUntil } : {}),
          ...(patch.lastRunAt !== undefined ? { lastRunAt: patch.lastRunAt } : {}),
          ...(patch.lastSuccessAt !== undefined ? { lastSuccessAt: patch.lastSuccessAt } : {}),
          ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
          ...(patch.payload !== undefined ? { payload: patch.payload } : {}),
        },
      });
    return;
  }

  // LokiJS fallback for default single-instance mode.
  try {
    const col = await getCollection("sync_metadata");
    const key = `sync_job:${name}`;
    const existing = col.findOne({ key } as object) as Record<string, unknown> | null;
    const doc = {
      ...(existing ?? {}),
      key,
      name,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    if (existing) col.update(doc);
    else col.insert(doc);
    await saveDb();
  } catch {
    // best effort
  }
}
