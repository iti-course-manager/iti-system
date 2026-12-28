import { describe, expect, it } from "vitest";
import { crc32, zipStore } from "@/lib/zipStore";
import { readXlsxRows } from "@/lib/xlsxReader";

describe("crc32", () => {
  it("matches known CRC-32 values", () => {
    expect(crc32(Buffer.from(""))).toBe(0);
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

describe("zipStore", () => {
  it("writes a valid stored ZIP readable by the XLSX reader path", () => {
    const workbook = `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
    const sheet = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>7</v></c><c r="B1" t="inlineStr"><is><t>Zip</t></is></c></row></sheetData></worksheet>`;
    const zip = zipStore([
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: rels },
      { name: "xl/worksheets/sheet1.xml", data: sheet },
    ]);
    expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304"); // PK\x03\x04
    expect(readXlsxRows(zip)).toEqual([["7", "Zip"]]);
  });

  it("empty file list -> still a valid empty archive (EOCD only)", () => {
    const zip = zipStore([]);
    expect(zip.length).toBe(22);
    expect(zip.subarray(0, 4).toString("hex")).toBe("504b0506");
  });
});
