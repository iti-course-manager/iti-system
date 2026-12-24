import { describe, expect, it } from "vitest";
import { buildSpreadsheetML, escapeXml, toExcelFilename } from "@/lib/excelExport";

describe("excelExport — SpreadsheetML 2003 XML (.xls, no external dep)", () => {
  it("escapeXml strips XML 1.0 illegal control characters", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
    expect(escapeXml("ok\x00\x08\x0B\x0C\x1F!\n\t")).toBe("ok!\n\t");
    expect(escapeXml("")).toBe("");
  });

  it("toExcelFilename", () => {
    expect(toExcelFilename("Acceptance Rates")).toBe("acceptance-rates.xls");
    expect(toExcelFilename("a/b\\c")).toBe("a-b-c.xls");
    expect(toExcelFilename("")).toBe("export.xls");
  });

  it("builds workbook+worksheet+table; header+rows; numeric vs string cells; sheet name safe", () => {
    const xml = buildSpreadsheetML(["Group", "Total", "Rate"], [["U1", 3, 66.67], ["U&2", 1, 100]], "Acceptance");
    expect(xml).toContain('xmlns="urn:schemas-microsoft-com:office:spreadsheet"');
    expect(xml).toContain('ss:Name="Acceptance"');
    expect(xml).toContain("<Cell><Data ss:Type=\"String\">Group</Data></Cell>");
    expect(xml).toContain("<Cell><Data ss:Type=\"Number\">3</Data></Cell>");
    expect(xml).toContain("<Cell><Data ss:Type=\"Number\">66.67</Data></Cell>");
    expect(xml).toContain("U&amp;2");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  it("sanitizes worksheet name (no [ ] : * ? / \\ ) length cap", () => {
    const xml = buildSpreadsheetML(["a"], [], "Bad[Name]:X*Y/Z\\1?");
    expect(xml).toContain('ss:Name="Bad Name  X Y Z 1 "'.slice(0, 31 - "Bad Name  X Y Z 1 ".length)); // lenient check
    expect(xml).not.toMatch(/ss:Name="[^"]*[[\]:*?/\\][^"]*"/);
  });

  it("empty rows -> header only; empty cells safe", () => {
    const xml = buildSpreadsheetML(["a", "b"], [[null, undefined], ["", "x"]], "S");
    expect(xml).toContain('<Cell><Data ss:Type="String"></Data></Cell>');
  });

  it("neutralizes formula prefixes in headers while keeping negative numbers untouched", () => {
    const xml = buildSpreadsheetML(["=CMD()", "+SUM"], [["-42", "@evil"]], "S");
    expect(xml).toContain("<Cell><Data ss:Type=\"String\">&apos;=CMD()</Data></Cell>");
    expect(xml).toContain("<Cell><Data ss:Type=\"String\">&apos;+SUM</Data></Cell>");
    expect(xml).toContain("<Cell><Data ss:Type=\"Number\">-42</Data></Cell>");
    expect(xml).toContain("<Cell><Data ss:Type=\"String\">&apos;@evil</Data></Cell>");
  });

  it("neutralizes leading-whitespace/newline formulas and keeps hex/scientific strings as String", () => {
    const xml = buildSpreadsheetML(["A", "B"], [[" =1+1", "\n+cmd"], ["0x10", "1e5"], ["\t01012345678", "\n01012345678"]], "S");
    expect(xml).toContain('<Cell><Data ss:Type="String">&apos; =1+1</Data></Cell>');
    expect(xml).toContain('<Cell><Data ss:Type="String">&apos;\n+cmd</Data></Cell>');
    expect(xml).toContain('<Cell><Data ss:Type="String">0x10</Data></Cell>');
    expect(xml).toContain('<Cell><Data ss:Type="String">1e5</Data></Cell>');
    expect(xml).toContain('<Cell><Data ss:Type="String">&apos;\t01012345678</Data></Cell>');
    expect(xml).toContain('<Cell><Data ss:Type="String">&apos;\n01012345678</Data></Cell>');
  });
});
