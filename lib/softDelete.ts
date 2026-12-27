/**
 * Soft-delete + timestamp helpers (pure/import-clean).
 *
 * Records are archived (`deletedAt` set) instead of hard-deleted so deletes
 * stay reversible and auditable. List getters filter deleted rows by
 * default; admin restore clears `deletedAt`. Users are deliberately NOT
 * soft-deleted (auth identity) — see lib/users.ts.
 */

export type SoftDeletable = {
  deletedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export function isSoftDeleted(doc: SoftDeletable | null | undefined): boolean {
  return Boolean(doc?.deletedAt && String(doc.deletedAt).trim());
}

export function activeOnly<T extends SoftDeletable>(docs: readonly T[]): T[] {
  return docs.filter((d) => !isSoftDeleted(d));
}

export function softDeletedOnly<T extends SoftDeletable>(docs: readonly T[]): T[] {
  return docs.filter((d) => isSoftDeleted(d));
}

/** Stamp created/updated on a new record (does not overwrite existing createdAt). */
export function stampCreated<T extends SoftDeletable>(doc: T, nowIso: string): T {
  return {
    ...doc,
    createdAt: doc.createdAt && String(doc.createdAt).trim() ? doc.createdAt : nowIso,
    updatedAt: nowIso,
  };
}

/** Stamp updatedAt (and clear nothing else). */
export function stampUpdated<T extends SoftDeletable>(doc: T, nowIso: string): T {
  return { ...doc, updatedAt: nowIso };
}

/** Archive a record: set deletedAt + updatedAt. */
export function softDelete<T extends SoftDeletable>(doc: T, nowIso: string): T {
  return { ...doc, deletedAt: nowIso, updatedAt: nowIso };
}

/** Restore a soft-deleted record: clear deletedAt, stamp updatedAt. */
export function restoreSoftDeleted<T extends SoftDeletable>(doc: T, nowIso: string): T {
  return { ...doc, deletedAt: null, updatedAt: nowIso };
}
