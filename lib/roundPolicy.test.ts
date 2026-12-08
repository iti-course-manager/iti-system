import { describe, expect, it } from "vitest";
import {
  evaluateRoundCapacity,
  canTransitionInterviewStatus,
  type RoundCapacityConfig,
} from "@/lib/roundPolicy";

describe("roundPolicy", () => {
  it("enforces per-course and per-round capacity", () => {
    const config: RoundCapacityConfig = { courseCapacity: 2, roundCapacity: 1 };
    const result = evaluateRoundCapacity({ courseCount: 1, roundCount: 1, config });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toBe("round_full");
    }
  });

  it("allows allocation when both capacities have room", () => {
    const result = evaluateRoundCapacity({
      courseCount: 1,
      roundCount: 0,
      config: { courseCapacity: 30, roundCapacity: 15 },
    });
    expect(result.allowed).toBe(true);
  });

  it("supports No-show and retake/appeal transitions", () => {
    expect(canTransitionInterviewStatus("Scheduled", "No-show")).toBe(true);
    expect(canTransitionInterviewStatus("No-show", "Retake")).toBe(true);
    expect(canTransitionInterviewStatus("Reject", "Appeal")).toBe(true);
    expect(canTransitionInterviewStatus("Approved", "Retake")).toBe(false);
  });
});
