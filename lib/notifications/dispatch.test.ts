import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { sendNotification, type NotificationDispatchInput } from "@/lib/notifications/dispatch";

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn().mockResolvedValue({ messageId: "test-message-id-1" }),
  createTransport: vi.fn(() => ({ sendMail: mocks.sendMail })),
}));

vi.mock("nodemailer", () => ({
  createTransport: mocks.createTransport,
}));

const baseInput: NotificationDispatchInput = {
  channel: "email",
  kind: "acceptance",
  locale: "en",
  to: "ahmed@example.com",
  data: { name: "Ahmed", course: "Python" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendMail.mockResolvedValue({ messageId: "test-message-id-1" });
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_USER = "user";
  process.env.SMTP_PASS = "pass";
});

afterEach(() => {
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
});

describe("sendNotification", () => {
  it("sends an email acceptance notification and returns the message id", async () => {
    const result = await sendNotification(baseInput);

    expect(mocks.createTransport).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    const mail = mocks.sendMail.mock.calls[0][0];
    expect(mail.to).toBe("ahmed@example.com");
    expect(mail.subject).toContain("Acceptance");
    expect(mail.text).toContain("Ahmed");
    expect(mail.text).toContain("Python");
    expect(result.success).toBe(true);
    expect(result.messageId).toBe("test-message-id-1");
    expect(result.error).toBeUndefined();
  });

  it("builds the message body from templates for interview_date", async () => {
    await sendNotification({
      ...baseInput,
      kind: "interview_date",
      data: { name: "Ahmed", course: "Python", date: "2026-12-10 10:00", location: "Room 3" },
    });

    const mail = mocks.sendMail.mock.calls[0][0];
    expect(mail.subject).toContain("Interview");
    expect(mail.text).toContain("Ahmed");
    expect(mail.text).toContain("2026-12-10 10:00");
    expect(mail.text).toContain("Room 3");
  });

  it("builds an Arabic round_assignment notification via WhatsApp", async () => {
    const result = await sendNotification({
      ...baseInput,
      channel: "whatsapp",
      kind: "round_assignment",
      locale: "ar",
      to: "+201000000000",
      data: { name: "أحمد", round: "المجموعة الأولى" },
    });

    expect(mocks.createTransport).not.toHaveBeenCalled();
    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it("returns failure when the email transport throws", async () => {
    mocks.sendMail.mockRejectedValue(new Error("SMTP down"));
    const result = await sendNotification(baseInput);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.messageId).toBeUndefined();
  });

  it("returns failure when the transport is not configured", async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    const result = await sendNotification(baseInput);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.messageId).toBeUndefined();
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
});
