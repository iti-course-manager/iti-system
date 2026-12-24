/**
 * Minimal .xlsx reader (server-only, Node zlib) — no external dependency.
 *
 * .xlsx is a ZIP of XML parts. We read the ZIP central directory, inflate the
 * workbook / rels / sharedStrings / first worksheet, and return the first
 * worksheet as a string[][] (cells keep their display text; shared strings,
 * inline strings, booleans and numbers are resolved; formulas use the cached
 * <v> result). Parsing workbook BYTES is the caller's job per
 * lib/quizBankImport.ts, which this feeds.
 */

import { inflateRawSync } from "node:zlib";

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  dataOffset: number;
};

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;

const MAX_ENTRY_BYTES = 15 * 1024 * 1024;
const MAX_COLS = 128;
const MAX_ROWS = 100_000;

function listZipEntries(buf: Buffer): Map<string, ZipEntry> {
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Not a ZIP/XLSX file (no end-of-central-directory record).");

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CENTRAL_SIG) break;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    if (offset + 46 + nameLen > buf.length || localOffset + 30 > buf.length) break;
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLen);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLen + localExtraLen;
    if (dataOffset < 0 || dataOffset + compressedSize > buf.length) break;
    entries.set(name, { name, method, compressedSize, dataOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipEntry(buf: Buffer, entry: ZipEntry): Buffer {
  const raw = buf.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  if (entry.method === 0) {
    if (raw.length > MAX_ENTRY_BYTES) throw new Error("XLSX entry exceeds maximum allowed size.");
    return Buffer.from(raw);
  }
  if (entry.method === 8) {
    return inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES });
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method}.`);
}

function readEntryText(buf: Buffer, entries: Map<string, ZipEntry>, name: string): string | null {
  const entry = entries.get(name);
  if (!entry) return null;
  return readZipEntry(buf, entry).toString("utf8");
}

function safeFromCodePoint(cp: number): string {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
}

function decodeXml(text: string): string {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeFromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function attr(tag: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp(`(?:^|\\s)${escaped}="([^"]*)"`));
  return match ? decodeXml(match[1]) : "";
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml))) {
    const cleaned = m[1].replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
    const texts: string[] = [];
    const tRe = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
    let mt: RegExpExecArray | null;
    while ((mt = tRe.exec(cleaned))) {
      if (mt[1] !== undefined) texts.push(decodeXml(mt[1]));
    }
    out.push(texts.join(""));
  }
  return out;
}

function colIndexFromRef(ref: string): number {
  const letters = (ref.match(/^[A-Za-z]+/) || [""])[0].toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseSheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(xml))) {
    const rowAttrs = m[1] || "";
    const rowNumRaw = attr(rowAttrs, "r");
    const rowNum = rowNumRaw ? Number(rowNumRaw) : rows.length + 1;
    const targetRowIdx = Number.isInteger(rowNum) && rowNum >= 1 ? rowNum - 1 : rows.length;
    if (targetRowIdx >= MAX_ROWS) {
      throw new Error(`Row index ${targetRowIdx + 1} exceeds maximum allowed (${MAX_ROWS}).`);
    }
    while (rows.length < targetRowIdx) rows.push([]);

    const inner = m[2] || "";
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c: RegExpExecArray | null;
    while ((c = cellRe.exec(inner))) {
      const attrs = c[1] || "";
      const body = c[2] || "";
      const ref = attr(attrs, "r");
      const type = attr(attrs, "t");
      const idx = ref ? colIndexFromRef(ref) : cells.length;
      let value = "";
      if (type === "inlineStr") {
        const cleaned = body.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
        const texts: string[] = [];
        const tRe = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
        let mt: RegExpExecArray | null;
        while ((mt = tRe.exec(cleaned))) {
          if (mt[1] !== undefined) texts.push(decodeXml(mt[1]));
        }
        value = texts.join("");
      } else {
        const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const raw = v ? decodeXml(v[1]) : "";
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
        else value = raw;
      }
      if (idx < 0 || idx >= MAX_COLS) {
        if (value === "") continue;
        throw new Error(`Column index ${idx + 1} exceeds maximum allowed (${MAX_COLS}).`);
      }
      while (cells.length < idx) cells.push("");
      cells[idx] = value;
    }
    rows[targetRowIdx] = cells;
  }
  // Drop trailing fully-empty rows.
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  return rows;
}

function firstSheetPath(buf: Buffer, entries: Map<string, ZipEntry>): string | null {
  const workbook = readEntryText(buf, entries, "xl/workbook.xml");
  const rels = readEntryText(buf, entries, "xl/_rels/workbook.xml.rels");
  if (workbook && rels) {
    const firstSheet = (workbook.match(/<sheet\b[^>]*>/g) || [])[0] || "";
    const rid = attr(firstSheet, "r:id");
    if (rid) {
      const relTag = (rels.match(/<Relationship\b[^>]*>/g) || []).find((tag) => attr(tag, "Id") === rid);
      const target = relTag ? attr(relTag, "Target") : "";
      if (target) {
        let normalized = target.replace(/^\/+/, "");
        if (!normalized.startsWith("xl/")) normalized = `xl/${normalized}`;
        if (entries.has(normalized)) return normalized;
      }
    }
  }
  return [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)) ?? null;
}

/** Reads the first worksheet of an .xlsx workbook as rows of display strings. */
export function readXlsxRows(bytes: Uint8Array | Buffer): string[][] {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buf.length < 22) throw new Error("Not a ZIP/XLSX file (too small).");
  const entries = listZipEntries(buf);
  const sharedXml = readEntryText(buf, entries, "xl/sharedStrings.xml");
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];
  const sheetPath = firstSheetPath(buf, entries);
  if (!sheetPath) throw new Error("XLSX contains no worksheet.");
  const sheetXml = readEntryText(buf, entries, sheetPath);
  if (!sheetXml) throw new Error("XLSX worksheet is unreadable.");
  return parseSheetRows(sheetXml, shared);
}
