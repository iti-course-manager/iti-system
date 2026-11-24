import { detectQuickDimensions } from "@/lib/dataManagerQuickFilter";
import type { ColumnKind } from "@/lib/dataManagerFilter";
import type { ReportAgg } from "@/lib/dataManagerAnalyze";

/**
 * Ready-made report templates for the Data Manager. Each template resolves
 * against real tab data into concrete builder state (group-by + aggregation);
 * unresolvable requirements surface as `missing` instead of silent garbage.
 */

export type PivotTemplateId =
  | "pivot-count"
  | "pivot-average"
  | "pivot-sum"
  | "pivot-min"
  | "pivot-max";

export type DomainTemplateId =
  | "applicants-by-university"
  | "interview-status-summary"
  | "faculty-distribution"
  | "round-grades-summary";

export type TemplateId = PivotTemplateId | DomainTemplateId | "custom";

export type TemplateMeta = {
  id: TemplateId;
  title: string;
  description: string;
  kind: "pivot" | "domain" | "custom";
};

export const REPORT_TEMPLATES: TemplateMeta[] = [
  { id: "pivot-count", title: "Count Report", description: "Rows per group for any column.", kind: "pivot" },
  { id: "pivot-average", title: "Average Report", description: "Mean of a numeric column per group.", kind: "pivot" },
  { id: "pivot-sum", title: "Sum Report", description: "Totals of a numeric column per group.", kind: "pivot" },
  { id: "pivot-min", title: "Minimum Report", description: "Lowest value per group.", kind: "pivot" },
  { id: "pivot-max", title: "Maximum Report", description: "Highest value per group.", kind: "pivot" },
  { id: "applicants-by-university", title: "Applicants by University", description: "Applicant counts per university.", kind: "domain" },
  { id: "interview-status-summary", title: "Interview Status Summary", description: "Pass / Waitlist / Reject breakdown.", kind: "domain" },
  { id: "faculty-distribution", title: "Faculty Distribution", description: "Applicant counts per faculty.", kind: "domain" },
  { id: "round-grades-summary", title: "Round Grades Summary", description: "Average Total score per status group.", kind: "domain" },
  { id: "custom", title: "Custom Report", description: "Whatever the Report Builder currently holds.", kind: "custom" },
];

export type TabContext = {
  headers: string[];
  kinds: ColumnKind[];
};

/** All loaded tabs plus which one is active. */
export type TabContextMap = {
  tabs: Record<string, TabContext>;
  activeTab: string;
};

export type ResolvedTemplate = {
  id: TemplateId;
  targetTab: string;
  groupBy: number | null;
  agg: ReportAgg;
  aggCol: number | null;
  ready: boolean;
  missing: string[];
};

const PIVOT_AGGS: Record<PivotTemplateId, ReportAgg> = {
  "pivot-count": "count",
  "pivot-average": "average",
  "pivot-sum": "sum",
  "pivot-min": "min",
  "pivot-max": "max",
};

const TOTAL_SYNONYMS = ["total", "score", "grade", "points", "marks", "result"];
const FORM_TAB = "Form_Responses_1";

function firstIndexOfKind(kinds: ColumnKind[], kind: ColumnKind): number | null {
  const i = kinds.findIndex((k) => k === kind);
  return i === -1 ? null : i;
}

function firstNumericCol(headers: string[], kinds: ColumnKind[], preferTotalLike: boolean): number | null {
  const numericIdx = kinds.map((k, i) => (k === "numeric" ? i : -1)).filter((i) => i !== -1);
  if (numericIdx.length === 0) return null;
  if (!preferTotalLike) return numericIdx[0];
  const lowered = headers.map((h) => String(h).toLowerCase());
  const totalLike = numericIdx.find((i) => TOTAL_SYNONYMS.some((s) => lowered[i]?.includes(s)));
  return totalLike ?? numericIdx[0];
}

function contextOf(map: TabContextMap, tab: string): TabContext | null {
  return map.tabs[tab] ?? null;
}

function dimensionCol(headers: string[], dimension: "course" | "university" | "faculty" | "status"): number | null {
  const found = detectQuickDimensions(headers).find((d) => d.dimension === dimension);
  return found?.col ?? null;
}

export function resolveTemplate(id: TemplateId, map: TabContextMap): ResolvedTemplate {
  const activeTab = map.activeTab;
  const fail = (
    targetTab: string,
    agg: ReportAgg,
    missing: string[],
    partial?: Partial<Pick<ResolvedTemplate, "groupBy" | "aggCol">>,
  ): ResolvedTemplate => ({
    id,
    targetTab,
    groupBy: partial?.groupBy ?? null,
    agg,
    aggCol: partial?.aggCol ?? null,
    ready: false,
    missing,
  });

  if (id === "custom") {
    return { id, targetTab: activeTab, groupBy: null, agg: "count", aggCol: null, ready: true, missing: [] };
  }

  if (id.startsWith("pivot-")) {
    const agg = PIVOT_AGGS[id as PivotTemplateId];
    const ctx = contextOf(map, activeTab);
    if (!ctx) return fail(activeTab, agg, ["Active tab data is unavailable."]);
    const kinds = ctx.kinds;
    const groupBy =
      firstIndexOfKind(kinds, "categorical") ??
      firstIndexOfKind(kinds, "text") ??
      (kinds.length > 0 ? 0 : null);
    const missing: string[] = [];
    if (groupBy === null) missing.push("No groupable column in this tab.");
    let aggCol: number | null = null;
    if (agg !== "count") {
      aggCol = firstNumericCol(ctx.headers, kinds, false);
      if (aggCol === null) missing.push("No numeric column to calculate on.");
    }
    if (missing.length > 0) return fail(activeTab, agg, missing, { groupBy, aggCol });
    return { id, targetTab: activeTab, groupBy, agg, aggCol, ready: true, missing: [] };
  }

  // Domain templates resolve against their home tab when it is loaded.
  const wantFormTab = id !== "round-grades-summary";
  const homeTab =
    id === "round-grades-summary"
      ? activeTab
      : map.tabs[FORM_TAB] !== undefined && wantFormTab
        ? FORM_TAB
        : activeTab;
  const ctx = contextOf(map, homeTab);
  if (!ctx) return fail(homeTab, "count", [`Tab "${homeTab}" is not loaded.`]);

  if (id === "applicants-by-university" || id === "faculty-distribution") {
    const dimension = id === "applicants-by-university" ? "university" : "faculty";
    const groupBy = dimensionCol(ctx.headers, dimension);
    if (groupBy === null) {
      return fail(homeTab, "count", [`No ${dimension} column in "${homeTab}".`]);
    }
    return { id, targetTab: homeTab, groupBy, agg: "count", aggCol: null, ready: true, missing: [] };
  }

  if (id === "interview-status-summary") {
    const groupBy = dimensionCol(ctx.headers, "status");
    if (groupBy === null) {
      return fail(homeTab, "count", [`No status column in "${homeTab}".`]);
    }
    return { id, targetTab: homeTab, groupBy, agg: "count", aggCol: null, ready: true, missing: [] };
  }

  // round-grades-summary
  const groupBy =
    dimensionCol(ctx.headers, "status") ??
    firstIndexOfKind(ctx.kinds, "categorical") ??
    firstIndexOfKind(ctx.kinds, "text");
  const aggCol = firstNumericCol(ctx.headers, ctx.kinds, true);
  const missing: string[] = [];
  if (groupBy === null) missing.push(`No groupable column in "${homeTab}".`);
  if (aggCol === null) missing.push(`No score column in "${homeTab}".`);
  if (missing.length > 0) return fail(homeTab, "average", missing, { groupBy, aggCol });
  return { id, targetTab: homeTab, groupBy, agg: "average", aggCol, ready: true, missing: [] };
}
