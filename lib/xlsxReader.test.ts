import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { readXlsxRows } from "@/lib/xlsxReader";

// ---- minimal ZIP writer (stored or deflated) for fixtures ----
function crc32(data: Buffer): number {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function zip(files: { name: string; data: Buffer | string; deflate?: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, "utf8");
    const method = f.deflate ? 8 : 0;
    const payload = f.deflate ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + payload.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

const workbook = `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Questions" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
const shared = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Question</t></si><si><t>Category</t></si><si><r><t>Rich </t></r><r><t>text</t></r></si></sst>`;
const sheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>42</v></c><c r="D2" t="inlineStr"><is><t>Inline &amp; text</t></is></c></row>
</sheetData></worksheet>`;

function fixture(deflate = false): Buffer {
  return zip([
    { name: "xl/workbook.xml", data: workbook, deflate },
    { name: "xl/_rels/workbook.xml.rels", data: rels, deflate },
    { name: "xl/sharedStrings.xml", data: shared, deflate },
    { name: "xl/worksheets/sheet1.xml", data: sheet, deflate },
  ]);
}

describe("readXlsxRows", () => {
  it("reads the first worksheet from a stored .xlsx (shared + inline + numeric cells)", () => {
    expect(readXlsxRows(fixture(false))).toEqual([
      ["Question", "Category"],
      ["Rich text", "", "42", "Inline & text"],
    ]);
  });

  it("reads deflated (method 8) entries", () => {
    expect(readXlsxRows(fixture(true))[1]).toEqual(["Rich text", "", "42", "Inline & text"]);
  });

  it("throws on non-ZIP / malformed input", () => {
    expect(() => readXlsxRows(Buffer.from("not a zip"))).toThrow(/not a zip|zip/i);
  });

  it("throws when the workbook has no worksheet", () => {
    const empty = zip([{ name: "xl/workbook.xml", data: workbook }]);
    expect(() => readXlsxRows(empty)).toThrow(/worksheet/i);
  });

  it("handles self-closing <t/>, strips <rPh>, preserves row gaps, and skips empty cells beyond MAX_COLS", () => {
    const edgeShared = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t/><t>After</t></si><si><t>Kanji</t><rPh sb="0" eb="1"><t>ph</t></rPh></si></sst>`;
    const edgeSheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c></row>
<row r="3"><c r="A3" t="s"><v>1</v></c><c r="ZZ3"/></row>
</sheetData></worksheet>`;
    const buf = zip([
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: rels },
      { name: "xl/sharedStrings.xml", data: edgeShared },
      { name: "xl/worksheets/sheet1.xml", data: edgeSheet },
    ]);
    expect(readXlsxRows(buf)).toEqual([["After"], [], ["Kanji"]]);
  });

  it("throws on a crafted row number beyond the row cap instead of allocating it", () => {
    const evilSheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c></row>
<row r="999999999"><c r="A999999999" t="s"><v>1</v></c></row>
</sheetData></worksheet>`;
    const buf = zip([
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: rels },
      { name: "xl/sharedStrings.xml", data: shared },
      { name: "xl/worksheets/sheet1.xml", data: evilSheet },
    ]);
    expect(() => readXlsxRows(buf)).toThrow(/exceeds maximum/);
  });
});
