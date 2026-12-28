import { describe, expect, it } from "vitest";
import { buildNotificationMessage } from "@/lib/notifications/templates";

describe("notification templates", () => {
  it("builds interview date notification", () => {
    const msg = buildNotificationMessage({
      channel: "whatsapp",
      kind: "interview_date",
      data: { name: "Ahmed", course: "Python", date: "2026-12-10 10:00" },
    });
    expect(msg.subject).toContain("Interview");
    expect(msg.body).toContain("Ahmed");
    expect(msg.body).toContain("Python");
    expect(msg.body).toContain("2026-12-10 10:00");
  });

  it("builds acceptance notification", () => {
    const msg = buildNotificationMessage({
      channel: "email",
      kind: "acceptance",
      data: { name: "Ahmed", course: "Python" },
    });
    expect(msg.subject).toContain("Acceptance");
    expect(msg.body).toContain("Congratulations");
    expect(msg.body).toContain("Ahmed");
  });

  it("builds round assignment notification", () => {
    const msg = buildNotificationMessage({
      channel: "whatsapp",
      kind: "round_assignment",
      data: { name: "Ahmed", round: "Python R1" },
    });
    expect(msg.body).toContain("Python R1");
  });
});
