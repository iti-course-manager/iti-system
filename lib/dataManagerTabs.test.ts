import { describe, expect, it } from "vitest";
import {
  DANGER_ZONE_ACK,
  isDangerZoneConfirmed,
  isEditableTab,
  isReadOnlyTab,
  mergeTabs,
} from "@/lib/dataManagerTabs";

const isSystemTab = (t: string) => ["SystemUsers", "RoundSettings", "Courses"].includes(t);

describe("read-only vs editable", () => {
  it("settings tabs are always read-only; main system tabs read-only; main normal editable", () => {
    expect(isReadOnlyTab("settings", "RoundSettings", isSystemTab)).toBe(true);
    expect(isReadOnlyTab("main", "SystemUsers", isSystemTab)).toBe(true);
    expect(isReadOnlyTab("main", "R1", isSystemTab)).toBe(false);
    expect(isReadOnlyTab("main", "Form_Responses_1", isSystemTab)).toBe(false);
    expect(isEditableTab({ readOnly: false })).toBe(true);
    expect(isEditableTab({ readOnly: true })).toBe(false);
  });
});

describe("danger zone", () => {
  it("requires confirmDanger=true AND token", () => {
    expect(DANGER_ZONE_ACK).toBe("CONFIRM_DANGER_ZONE");
    expect(isDangerZoneConfirmed(true, DANGER_ZONE_ACK)).toBe(true);
    expect(isDangerZoneConfirmed(true, "nope")).toBe(false);
    expect(isDangerZoneConfirmed(false, DANGER_ZONE_ACK)).toBe(false);
    expect(isDangerZoneConfirmed(undefined, undefined)).toBe(false);
  });
});

describe("mergeTabs", () => {
  it("exposes every main + settings tab, tags source + spreadsheet, read-only flags, dedupes", () => {
    const tabs = mergeTabs(
      [{ title: "Form_Responses_1", sheetId: 0 }, { title: "R1", sheetId: 1 }],
      [{ title: "SystemUsers", sheetId: 0 }, { title: "RoundSettings", sheetId: 3 }, { title: "Courses", sheetId: 4 }, { title: "QuizQuestions", sheetId: 5 }],
      "MAIN_ID",
      "SETTINGS_ID",
      isSystemTab,
    );
    expect(tabs.length).toBe(6);
    const byTitle = Object.fromEntries(tabs.map((t) => [`${t.source}:${t.title}`, t]));
    expect(byTitle["main:Form_Responses_1"].spreadsheetId).toBe("MAIN_ID");
    expect(byTitle["main:Form_Responses_1"].readOnly).toBe(false);
    expect(byTitle["main:R1"].readOnly).toBe(false);
    expect(byTitle["settings:SystemUsers"].spreadsheetId).toBe("SETTINGS_ID");
    expect(byTitle["settings:SystemUsers"].readOnly).toBe(true);
    expect(byTitle["settings:RoundSettings"].readOnly).toBe(true);
    expect(byTitle["settings:Courses"].readOnly).toBe(true);
    expect(byTitle["settings:QuizQuestions"].readOnly).toBe(true);
  });
});
