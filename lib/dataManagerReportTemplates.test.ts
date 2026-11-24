import { describe, expect, it } from "vitest";
import {
  REPORT_TEMPLATES,
  resolveTemplate,
  type TabContextMap,
} from "@/lib/dataManagerReportTemplates";

const FORM_HEADERS = ["Timestamp", "Name", "Phone", "Course", "University", "Faculty", "Interview", "Quiz"];
const FORM_KINDS = ["text", "text", "text", "categorical", "categorical", "categorical", "categorical", "numeric"] as const;

function contexts(active = "Form_Responses_1"): TabContextMap {
  return {
    tabs: {
      Form_Responses_1: { headers: FORM_HEADERS, kinds: [...FORM_KINDS] },
      "Round A": { headers: ["Name", "Phone", "Total", "Final Status"], kinds: ["text", "text", "numeric", "categorical"] },
    },
    activeTab: active,
  };
}

describe("REPORT_TEMPLATES catalog", () => {
  it("ships five pivot-kind, four domain, and one custom template", () => {
    const kinds = REPORT_TEMPLATES.map((t) => t.kind);
    expect(kinds.filter((k) => k === "pivot")).toHaveLength(5);
    expect(kinds.filter((k) => k === "domain")).toHaveLength(4);
    expect(kinds.filter((k) => k === "custom")).toHaveLength(1);
  });
});

describe("resolveTemplate pivots", () => {
  it("auto-picks the first categorical group column and first numeric value", () => {
    const r = resolveTemplate("pivot-average", contexts());
    expect(r.ready).toBe(true);
    expect(r.targetTab).toBe("Form_Responses_1");
    expect(FORM_HEADERS[r.groupBy ?? -1]).toBe("Course");
    expect(r.agg).toBe("average");
    expect(FORM_HEADERS[r.aggCol ?? -1]).toBe("Quiz");
  });

  it("count needs no value column", () => {
    const r = resolveTemplate("pivot-count", contexts());
    expect(r.ready).toBe(true);
    expect(r.aggCol).toBeNull();
  });

  it("reports missing pieces instead of resolving garbage", () => {
    const base = contexts();
    const noNumeric: TabContextMap = {
      tabs: {
        ...base.tabs,
        Form_Responses_1: { headers: ["Name", "Status"], kinds: ["text", "categorical"] },
      },
      activeTab: base.activeTab,
    };
    const r = resolveTemplate("pivot-sum", noNumeric);
    expect(r.ready).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
  });
});

describe("resolveTemplate domains", () => {
  it("wires applicants-by-university to the registration tab", () => {
    const r = resolveTemplate("applicants-by-university", contexts());
    expect(r.ready).toBe(true);
    expect(r.targetTab).toBe("Form_Responses_1");
    expect(FORM_HEADERS[r.groupBy ?? -1]).toBe("University");
    expect(r.agg).toBe("count");
  });

  it("falls back to the active tab when Form_Responses_1 is absent", () => {
    const onlyRound: TabContextMap = {
      tabs: {
        "Round A": { headers: ["Name", "Phone", "Total", "Final Status"], kinds: ["text", "text", "numeric", "categorical"] },
      },
      activeTab: "Round A",
    };
    const r = resolveTemplate("applicants-by-university", onlyRound);
    expect(r.targetTab).toBe("Round A");
  });

  it("resolves round-grades to average of the Total-like column", () => {
    const r = resolveTemplate("round-grades-summary", contexts("Round A"));
    expect(r.ready).toBe(true);
    expect(r.targetTab).toBe("Round A");
    expect(r.agg).toBe("average");
    expect(r.groupBy).not.toBeNull();
  });

  it("marks interview-status unresolvable without a status column", () => {
    const base = contexts();
    const noStatus: TabContextMap = {
      tabs: {
        ...base.tabs,
        Form_Responses_1: { headers: ["Name", "Phone"], kinds: ["text", "text"] },
      },
      activeTab: base.activeTab,
    };
    const r = resolveTemplate("interview-status-summary", noStatus);
    expect(r.ready).toBe(false);
  });
});
