import { describe, expect, it } from "vitest";
import { detectDelimiter, parseDelimited, rowsFromUpload } from "@/lib/importFile";

describe("parseDelimited", () => {
  it("parses plain CSV", () => {
    expect(parseDelimited("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("handles quoted fields, embedded commas and doubled quotes", () => {
    expect(parseDelimited('id,"last, first","say ""hi"""\n1,Smith,"x"')).toEqual([
      ["id", "last, first", 'say "hi"'],
      ["1", "Smith", "x"],
    ]);
  });

  it("strips BOM and handles CRLF", () => {
    expect(parseDelimited("\uFEFFa,b\r\n1,2\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("detects tabs and semicolons", () => {
    expect(detectDelimiter("a\tb\tc")).toBe("\t");
    expect(detectDelimiter("a;b;c")).toBe(";");
    expect(detectDelimiter("a,b;c")).toBe(",");
    expect(parseDelimited("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("empty input -> []", () => {
    expect(parseDelimited("")).toEqual([]);
    expect(parseDelimited("   ")).toEqual([["   "]]);
  });
});

describe("rowsFromUpload", () => {
  it("routes csv/tsv/txt through the delimiter parser", () => {
    expect(rowsFromUpload({ fileName: "q.csv", bytes: Buffer.from("a,b\n1,2") })).toEqual([["a", "b"], ["1", "2"]]);
    expect(rowsFromUpload({ fileName: "Q.TSV", bytes: Buffer.from("a\tb") })).toEqual([["a", "b"]]);
  });

  it("rejects unsupported extensions with a clear error", () => {
    expect(() => rowsFromUpload({ fileName: "q.xls", bytes: Buffer.from("x") })).toThrow(/unsupported/i);
    expect(() => rowsFromUpload({ fileName: "q.pdf", bytes: Buffer.from("x") })).toThrow(/unsupported/i);
  });

  it("routes .xlsx to the zip reader (garbage -> zip error)", () => {
    expect(() => rowsFromUpload({ fileName: "q.xlsx", bytes: Buffer.from("garbage") })).toThrow(/zip|xlsx/i);
  });
});
