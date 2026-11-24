import { describe, expect, it } from "vitest";
import {
  countPresetRows,
  createPreset,
  parsePresets,
  serializePresets,
  type FilterPreset,
} from "@/lib/dataManagerPresets";

function row(...cells: string[]) {
  return { data: cells };
}

const base: FilterPreset = {
  id: "p1",
  name: "Cairo passes",
  tab: "Form_Responses_1",
  filters: [
    { col: 1, op: "in", value: "", values: ["Cairo Univ"] },
    { col: 2, op: "equals", value: "pass" },
  ],
  rowQuery: "",
  createdAt: 1000,
};

describe("preset serialization", () => {
  it("round-trips through JSON", () => {
    expect(parsePresets(serializePresets([base]))).toEqual([base]);
  });

  it("fails closed on corrupt payloads", () => {
    expect(parsePresets("nope{{{")).toEqual([]);
    expect(parsePresets('{"x":1}')).toEqual([]);
  });

  it("drops malformed entries but keeps valid ones", () => {
    const parsed = parsePresets(
      JSON.stringify([{ ...base, id: "ok" }, { id: 5, name: "bad" }]),
    );
    expect(parsed.map((p) => p.id)).toEqual(["ok"]);
  });
});

describe("createPreset", () => {
  it("assigns unique ids and timestamps", () => {
    const a = createPreset("A", "Tab", [], "");
    const b = createPreset("B", "Tab", [], "");
    expect(a.id).not.toBe(b.id);
    expect(a.name).toBe("A");
    expect(typeof a.createdAt).toBe("number");
  });

  it("trims the name", () => {
    expect(createPreset("  spaced  ", "Tab", [], "").name).toBe("spaced");
  });
});

describe("countPresetRows", () => {
  const rows = [
    row("Ahmed", "Cairo Univ", "Pass"),
    row("Mona", "Giza Univ", "Pass"),
    row("Omar", "Cairo Univ", "Reject"),
  ];

  it("applies column filters and search exactly like the grid", () => {
    expect(countPresetRows(rows, base)).toBe(1);
    expect(countPresetRows(rows, { ...base, filters: [], rowQuery: "cairo" })).toBe(2);
    expect(countPresetRows(rows, { ...base, filters: [], rowQuery: "" })).toBe(3);
  });
});
