import { describe, expect, it } from "vitest";
import { reconcileByKey } from "@/lib/dbReconcile";

describe("reconcileByKey (DB vs Sheets divergence)", () => {
  const dbRows = [
    { email: "a@x", name: "A", role: "admin" },
    { email: "b@x", name: "B2", role: "instructor" },
    { email: "c@x", name: "C", role: "admin" },
  ];
  const sheetRows = [
    ["a@x", "A", "admin"],
    ["b@x", "B-old", "instructor"],
    ["d@x", "D", "admin"],
  ];

  it("reports only-in-db, only-in-sheets, differing, matched", () => {
    const report = reconcileByKey(dbRows, sheetRows, { dbKey: "email", sheetKeyIndex: 0, fields: ["email", "name", "role"] });
    expect(report.onlyInDb).toEqual(["c@x"]);
    expect(report.onlyInSheets).toEqual(["d@x"]);
    expect(report.differing).toEqual(["b@x"]);
    expect(report.matched).toBe(1);
    expect(report.totalDb).toBe(3);
    expect(report.totalSheets).toBe(3);
  });

  it("identical sets -> clean report", () => {
    const report = reconcileByKey(
      [{ id: "1", v: "x" }],
      [["1", "x"]],
      { dbKey: "id", sheetKeyIndex: 0, fields: ["id", "v"] },
    );
    expect(report).toMatchObject({ matched: 1, differing: [], onlyInDb: [], onlyInSheets: [] });
  });

  it("empty inputs are safe; blank keys ignored", () => {
    expect(reconcileByKey([], [], { dbKey: "id", sheetKeyIndex: 0, fields: ["id"] }).matched).toBe(0);
    const report = reconcileByKey([{ id: "", v: "x" }], [["", "y"]], { dbKey: "id", sheetKeyIndex: 0, fields: ["id", "v"] });
    expect(report.totalDb).toBe(0);
    expect(report.totalSheets).toBe(0);
  });
});
