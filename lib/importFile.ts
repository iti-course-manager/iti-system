/**
 * Upload -> rows for the quiz bulk import. `.xlsx` bytes are parsed by
 * lib/xlsxReader.ts (ZIP+XML, no dependency); delimited text (.csv/.tsv/.txt)
 * goes through a small RFC-4180-style parser. Pure except the xlsx dispatch
 * which is server-only (Node zlib).
 */

import { readXlsxRows } from "@/lib/xlsxReader";

export type Delimiter = "," | ";" | "\t";

/** Picks the delimiter from the first non-empty line (most occurrences). */
export function detectDelimiter(text: string): Delimiter {
  const firstLine = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .find((line) => line.trim() !== "") ?? "";
  const counts: Record<Delimiter, number> = {
    "\t": (firstLine.match(/\t/g) || []).length,
    ";": (firstLine.match(/;/g) || []).length,
    ",": (firstLine.match(/,/g) || []).length,
  };
  let best: Delimiter = ",";
  for (const d of ["\t", ";", ","] as Delimiter[]) {
    if (counts[d] > counts[best]) best = d;
  }
  return best;
}

/** Parses delimited text (quotes, embedded delimiters, "" escapes, CRLF, BOM). */
export function parseDelimited(text: string): string[][] {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  if (src === "") return [];
  const delimiter = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Dispatches an uploaded file to rows by extension (.xlsx or delimited text). */
export function rowsFromUpload(input: { fileName: string; bytes: Uint8Array }): string[][] {
  const name = String(input.fileName ?? "").toLowerCase();
  if (name.endsWith(".xlsx")) return readXlsxRows(input.bytes);
  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
    return parseDelimited(Buffer.from(input.bytes).toString("utf8"));
  }
  throw new Error("Unsupported file type. Upload .xlsx, .csv, .tsv or .txt.");
}
