import { describe, expect, it } from "vitest";
import {
  classifyScreenChangeEvent,
  countScreenChanges,
  isExcessiveScreenChanges,
  buildScreenChangesPayload,
  createScreenChangeTracker,
  parseScreenChangesPayload,
  type ScreenChangeRecord,
  DEFAULT_MAX_SCREEN_CHANGES,
} from "@/lib/screenChange";

const now = () => Date.now();

function record(type: ScreenChangeRecord["type"], ts = now()): ScreenChangeRecord {
  return { type, timestamp: ts, url: "https://iti.local/quiz/1" };
}

describe("screen-change detection primitives", () => {
  it("classifies known browser events", () => {
    expect(classifyScreenChangeEvent("visibilitychange")).toBe("tab_switch");
    expect(classifyScreenChangeEvent("blur")).toBe("window_blur");
    expect(classifyScreenChangeEvent("focus")).toBe("window_focus");
    expect(classifyScreenChangeEvent("pageshow")).toBe("tab_switch");
    expect(classifyScreenChangeEvent("unknown_event")).toBe("other");
  });

  it("counts all screen change records", () => {
    const events = [record("tab_switch"), record("window_blur"), record("window_focus"), record("tab_switch")];
    expect(countScreenChanges(events)).toBe(4);
    expect(countScreenChanges([])).toBe(0);
  });

  it("flags attempts once switches exceed the allowed maximum (3)", () => {
    expect(DEFAULT_MAX_SCREEN_CHANGES).toBe(3);
    expect(isExcessiveScreenChanges(3, DEFAULT_MAX_SCREEN_CHANGES)).toBe(false);
    expect(isExcessiveScreenChanges(4, DEFAULT_MAX_SCREEN_CHANGES)).toBe(true);
    expect(isExcessiveScreenChanges(10, 3)).toBe(true);
    expect(isExcessiveScreenChanges(0, 5)).toBe(false);
  });

  it("builds a screen_changes payload with counts and flag", () => {
    const events = [record("tab_switch"), record("window_blur"), record("tab_switch")];
    const payload = buildScreenChangesPayload(events);

    expect(payload.count).toBe(3);
    expect(payload.flagged).toBe(false);
    expect(Array.isArray(payload.events)).toBe(true);
    expect(payload.events[0].type).toBe("tab_switch");

    const excessive = buildScreenChangesPayload([...events, record("tab_switch"), record("tab_switch"), record("tab_switch"), record("tab_switch")]);
    expect(excessive.count).toBe(7);
    expect(excessive.flagged).toBe(true);
  });

  it("uses DEFAULT_MAX_SCREEN_CHANGES when no threshold is provided", () => {
    expect(DEFAULT_MAX_SCREEN_CHANGES).toBeGreaterThan(0);
    const atLimit = buildScreenChangesPayload(Array.from({ length: DEFAULT_MAX_SCREEN_CHANGES }, () => record("tab_switch")));
    expect(atLimit.flagged).toBe(false);
    const overLimit = buildScreenChangesPayload(Array.from({ length: DEFAULT_MAX_SCREEN_CHANGES + 1 }, () => record("tab_switch")));
    expect(overLimit.flagged).toBe(true);
  });

  it("records live events through a tracker and snapshots a payload", () => {
    let clock = 1_000;
    const tracker = createScreenChangeTracker({ now: () => clock });
    expect(tracker.count).toBe(0);

    tracker.record("visibilitychange");
    clock += 500;
    tracker.record("blur");
    clock += 500;
    tracker.record("focus");
    clock += 500;
    tracker.record("pageshow");

    expect(tracker.count).toBe(4);
    const snapshot = tracker.snapshot();
    expect(snapshot.count).toBe(4);
    expect(snapshot.flagged).toBe(true);
    expect(snapshot.events[0]).toMatchObject({ type: "tab_switch", timestamp: 1_000 });
    expect(snapshot.events[1]).toMatchObject({ type: "window_blur", timestamp: 1_500 });

    tracker.reset();
    expect(tracker.count).toBe(0);
    expect(tracker.snapshot().flagged).toBe(false);
  });

  it("parses a stored payload and tolerates malformed content", () => {
    const payload = buildScreenChangesPayload([record("tab_switch")]);
    expect(parseScreenChangesPayload(JSON.stringify(payload))).toEqual(payload);
    expect(parseScreenChangesPayload("")).toBeNull();
    expect(parseScreenChangesPayload("not json")).toBeNull();
    expect(parseScreenChangesPayload("{}")).toBeNull();
  });
});
