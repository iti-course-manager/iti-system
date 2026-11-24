import { describe, expect, it } from "vitest";
import { parseTabTitle, stripCacheNamespace } from "@/lib/googleSheets";

describe("stripCacheNamespace", () => {
  it("strips the spreadsheet prefix so invalidation can match", () => {
    expect(stripCacheNamespace("sheetId123::'test1'!A:Z")).toBe("'test1'!A:Z");
    expect(parseTabTitle(stripCacheNamespace("sheetId123::'test1'!A:Z"))).toBe("test1");
  });

  it("leaves legacy un-namespaced keys untouched", () => {
    expect(stripCacheNamespace("'test1'!A:Z")).toBe("'test1'!A:Z");
    expect(stripCacheNamespace("plain")).toBe("plain");
  });
});
