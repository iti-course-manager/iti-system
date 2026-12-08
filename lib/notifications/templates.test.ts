import { describe, expect, it } from "vitest";
import { buildNotificationMessage } from "@/lib/notifications/templates";

describe("notification templates", () => {
  it("builds interview date notification", () => {
    const msg = buildNotificationMessage({
      channel: "whatsapp",
      kind: "interview_date",
      locale: "en",
      data: { name: "Ahmed", course: "Python", date: "2026-12-10 10:00" },
    });
    expect(msg.subject).toContain("Interview");
    expect(msg.body).toContain("Ahmed");
    expect(msg.body).toContain("Python");
    expect(msg.body).toContain("2026-12-10 10:00");
  });

  it("builds Arabic acceptance notification", () => {
    const msg = buildNotificationMessage({
      channel: "email",
      kind: "acceptance",
      locale: "ar",
      data: { name: "أحمد", course: "Python" },
    });
    expect(msg.body).toContain("مبروك");
    expect(msg.body).toContain("أحمد");
  });

  it("builds round assignment notification", () => {
    const msg = buildNotificationMessage({
      channel: "whatsapp",
      kind: "round_assignment",
      locale: "en",
      data: { name: "Ahmed", round: "Python R1" },
    });
    expect(msg.body).toContain("Python R1");
  });
});
