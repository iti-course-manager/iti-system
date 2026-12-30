import { and, eq, like, or, sql } from "drizzle-orm";
import { getDrizzleDb } from "@/lib/server/db/client";
import { postgresEnabled } from "@/lib/server/config";
import { collectionDocuments } from "@/lib/server/db/schema";

export function pgDocumentsEnabled(): boolean {
  return postgresEnabled() && Boolean(getDrizzleDb());
}

export async function getDocument(collection: string, key: string): Promise<Record<string, unknown> | null> {
  const db = getDrizzleDb();
  if (!db) return null;
  const rows = await db
    .select({ data: collectionDocuments.data })
    .from(collectionDocuments)
    .where(and(eq(collectionDocuments.collection, collection), eq(collectionDocuments.key, key)))
    .limit(1);
  return (rows[0]?.data as Record<string, unknown> | undefined) ?? null;
}

export async function listDocuments(collection: string): Promise<Record<string, unknown>[]> {
  const db = getDrizzleDb();
  if (!db) return [];
  const rows = await db
    .select({ data: collectionDocuments.data })
    .from(collectionDocuments)
    .where(eq(collectionDocuments.collection, collection));
  return rows.map((r) => r.data as Record<string, unknown>);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Fetch only enrollment documents belonging to a single round so Postgres
 * never deserializes every round's enrollments on dashboard/classroom loads.
 */
export async function listEnrollmentsForRound(round: string): Promise<Record<string, unknown>[]> {
  const db = getDrizzleDb();
  if (!db) return [];
  const encodedPrefix = `${escapeLike(encodeURIComponent(round))}::%`;
  const rows = await db
    .select({ data: collectionDocuments.data })
    .from(collectionDocuments)
    .where(
      and(
        eq(collectionDocuments.collection, "enrollments"),
        or(
          sql`${collectionDocuments.data}->>'round' = ${round}`,
          like(collectionDocuments.key, encodedPrefix),
        ),
      ),
    );
  return rows.map((r) => r.data as Record<string, unknown>);
}

export async function upsertDocument(collection: string, key: string, data: Record<string, unknown>): Promise<void> {
  const db = getDrizzleDb();
  if (!db) return;
  await db
    .insert(collectionDocuments)
    .values({ collection, key, data, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [collectionDocuments.collection, collectionDocuments.key],
      set: { data, updatedAt: new Date() },
    });
}

export async function deleteDocument(collection: string, key: string): Promise<void> {
  const db = getDrizzleDb();
  if (!db) return;
  await db
    .delete(collectionDocuments)
    .where(and(eq(collectionDocuments.collection, collection), eq(collectionDocuments.key, key)));
}
