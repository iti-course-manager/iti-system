/**
 * Template-based notification messages (WhatsApp/Email).
 * Pure/import-clean. Actual delivery is handled by server actions/providers.
 */

export type NotificationChannel = "whatsapp" | "email";
export type NotificationKind =
  | "interview_date"
  | "acceptance"
  | "rejection"
  | "round_assignment";

export type NotificationData = {
  name?: string;
  course?: string;
  date?: string;
  round?: string;
  location?: string;
  notes?: string;
};

export type NotificationMessage = {
  subject: string;
  body: string;
};

export function buildNotificationMessage(input: {
  channel: NotificationChannel;
  kind: NotificationKind;
  data: NotificationData;
}): NotificationMessage {
  const { kind, data } = input;
  const name = data.name || "Applicant";
  const course = data.course || "the course";
  const date = data.date || "";
  const round = data.round || "";

  switch (kind) {
    case "interview_date":
      return {
        subject: "Interview Appointment",
        body: `Hello ${name}, your interview for ${course} is scheduled on ${date}${data.location ? ` at ${data.location}` : ""}. Please be on time.`,
      };
    case "acceptance":
      return {
        subject: "Acceptance",
        body: `Congratulations ${name}! You have been accepted to ${course}.`,
      };
    case "rejection":
      return {
        subject: "Application Update",
        body: `Hello ${name}, thank you for applying to ${course}. Unfortunately, you were not selected this round.`,
      };
    case "round_assignment":
      return {
        subject: "Round Assignment",
        body: `Hello ${name}, you have been assigned to round ${round}${course ? ` for ${course}` : ""}.`,
      };
  }
}
