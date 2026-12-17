import { describe, expect, it } from "vitest";
import { buildEntityReportCsvContent } from "@/lib/entityReportPdf";

describe("entityReportPdf CSV builder", () => {
  it("renders title, metadata, KPIs, notes, and tables", () => {
    const csv = buildEntityReportCsvContent({
      filename: "course-python",
      category: "Course Report",
      title: "Python Track",
      subtitle: "60 hrs",
      metadata: [{ label: "Category", value: "Backend" }],
      kpis: [
        { label: "Rounds", value: "4" },
        { label: "Pass Rate", value: "90%" },
      ],
      notes: [
        { heading: "Syllabus", body: "Week 1: Basics" },
        { heading: "Empty Note", body: "   " },
      ],
      tables: [
        {
          title: "Rounds",
          headers: ["Round", "Status"],
          rows: [["Python R1", "Finalized"]],
        },
      ],
    });

    expect(csv).toContain("Python Track");
    expect(csv).toContain("60 hrs");
    expect(csv).toContain("Category,Backend");
    expect(csv).toContain("Rounds,Pass Rate");
    expect(csv).toContain("4,90%");
    expect(csv).toContain("Syllabus,Week 1: Basics");
    expect(csv).not.toContain("Empty Note");
    expect(csv).toContain("=== Rounds ===");
    expect(csv).toContain("Round,Status");
    expect(csv).toContain("Python R1,Finalized");
  });

  it("neutralizes formula-injection prefixes and escapes commas/quotes", () => {
    const csv = buildEntityReportCsvContent({
      filename: "injection-test",
      category: "Test",
      title: "=HYPERLINK(\"bad\")",
      tables: [
        {
          title: "Students",
          headers: ["Name", "Formula", "Quote"],
          rows: [
            ["+123", "@SUM(A1)", 'He said "hi, team"'],
            ["-45", "\u0000=CMD()", "|pipe"],
          ],
        },
      ],
    });

    expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
    expect(csv).toContain("'+123,'@SUM(A1),\"He said \"\"hi, team\"\"\"");
    expect(csv).toContain("'-45,'=CMD(),'|pipe");
  });
});
