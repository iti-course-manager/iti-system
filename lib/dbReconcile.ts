/**
 * DB <-> Sheets divergence check (pure). The live DB and its Sheets backup
 * mirror can drift (failed dual-writes, external sheet edits). This compares
 * rows by key so the nightly cron can report — and operators can see —
 * exactly which keys exist on only one side or differ, instead of the push
 * silently overwriting. Keys are identifiers already visible in both
 * stores (emails, round names, course names); never call this with PII keys
 * in logs — reports carry counts + keys only for operational tabs.
 */

export type ReconcileReport = {
  matched: number;
  differing: string[];
  onlyInDb: string[];
  onlyInSheets: string[];
  totalDb: number;
  totalSheets: number;
};

const str = (v: unknown): string => String(v ?? "").trim();

export function reconcileByKey(
  dbRows: Record<string, unknown>[],
  sheetRows: string[][],
  opts: { dbKey: string; sheetKeyIndex: number; fields: string[]; sheetFieldIndices?: number[] },
): ReconcileReport {
  const dbByKey = new Map<string, Record<string, unknown>>();
  for (const row of Array.isArray(dbRows) ? dbRows : []) {
    const key = str(row?.[opts.dbKey]);
    if (key) dbByKey.set(key, row);
  }
  const sheetByKey = new Map<string, string[]>();
  for (const row of Array.isArray(sheetRows) ? sheetRows : []) {
    const key = str(row?.[opts.sheetKeyIndex]);
    if (key) sheetByKey.set(key, row);
  }

  const differing: string[] = [];
  const onlyInDb: string[] = [];
  let matched = 0;

  for (const [key, dbRow] of dbByKey) {
    const sheetRow = sheetByKey.get(key);
    if (!sheetRow) {
      onlyInDb.push(key);
      continue;
    }
    const differs = opts.fields.some((field, i) => {
      // Explicit column mapping takes precedence; otherwise fall back to fields[0] -> sheetKeyIndex.
      const sheetIdx =
        opts.sheetFieldIndices?.[i] ??
        (i === 0 && opts.sheetKeyIndex !== 0 ? opts.sheetKeyIndex : i);
      return str(dbRow[field]) !== str(sheetRow[sheetIdx]);
    });
    if (differs) differing.push(key);
    else matched++;
  }

  const onlyInSheets = [...sheetByKey.keys()].filter((k) => !dbByKey.has(k));
  return {
    matched,
    differing: differing.sort(),
    onlyInDb: onlyInDb.sort(),
    onlyInSheets: onlyInSheets.sort(),
    totalDb: dbByKey.size,
    totalSheets: sheetByKey.size,
  };
}

/** True when either side has rows the other lacks, or any row differs. */
export function hasDivergence(report: ReconcileReport): boolean {
  return report.onlyInDb.length > 0 || report.onlyInSheets.length > 0 || report.differing.length > 0;
}
