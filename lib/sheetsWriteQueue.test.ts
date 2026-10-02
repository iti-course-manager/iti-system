import { describe, expect, it } from "vitest";
import { chunkEntries } from "@/lib/sheetsWriteQueue";

describe("chunkEntries", () => {
  it("splits entries into full-sized chunks plus a remainder", () => {
    const entries = Array.from({ length: 250 }, (_, i) => ({ range: `A${i}`, values: [["x"]] }));
    const chunks = chunkEntries(entries, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);
  });

  it("returns a single chunk when under the size", () => {
    const entries = [{ range: "A1", values: [["x"]] }];
    expect(chunkEntries(entries, 100)).toHaveLength(1);
  });

  it("returns no chunks for an empty list", () => {
    expect(chunkEntries([], 100)).toEqual([]);
  });

  it("preserves order across chunks", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ range: `A${i}`, values: [[String(i)]] }));
    const flat = chunkEntries(entries, 2).flat();
    expect(flat.map((e) => e.range)).toEqual(["A0", "A1", "A2", "A3", "A4"]);
  });
});
