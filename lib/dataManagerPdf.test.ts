import { describe, expect, it } from "vitest";
import { buildReportPdf } from "@/lib/dataManagerPdf";

const input = {
  title: "Applicants by University",
  subtitle: "Form_Responses_1 · 248 rows · generated 2026-10-07",
  columns: ["Group", "Count", "Rows"],
  rows: [
    ["Cairo Univ", "120", "120"],
    ["Giza, Main Campus", "80", "80"],
    ['Said "hi"', "48", "48"],
  ],
  summary: [
    { label: "Total rows", value: "248" },
    { label: "Groups", value: "3" },
  ],
};

describe("buildReportPdf", () => {
  it("produces a non-empty PDF document", () => {
    const doc = buildReportPdf(input);
    const bytes = doc.output("arraybuffer") as ArrayBuffer;
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it("uses landscape for wide tables", () => {
    const wide = buildReportPdf({
      ...input,
      columns: ["A", "B", "C", "D", "E", "F"],
      rows: [["1", "2", "3", "4", "5", "6"]],
    });
    const narrow = buildReportPdf({ ...input, columns: ["A", "B"], rows: [["1", "2"]] });
    expect(wide.internal.pageSize.getWidth()).toBeGreaterThan(
      narrow.internal.pageSize.getWidth(),
    );
  });

  it("handles empty rows without throwing", () => {
    expect(() => buildReportPdf({ ...input, rows: [] })).not.toThrow();
  });
});
