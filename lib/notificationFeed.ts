/**
 * In-app notification feed (DB-only). Pure/import-clean types.
 */
export type NotificationKind = "announcement" | "chat_message" | "task_assigned" | "course_assigned";

export type NotificationFeedItem = {
  id: string;
  userEmail: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string;
  isRead: boolean;
  createdAt: string;
  meta?: Record<string, string>;
};

export type NotificationPrefs = {
  userEmail: string;
  mutedKinds: NotificationKind[];
  updatedAt: string;
};

export const NOTIFICATION_KINDS: NotificationKind[] = ["announcement", "chat_message", "task_assigned", "course_assigned"];

export function notificationKindLabel(kind: NotificationKind): string {
  switch (kind) {
    case "announcement": return "Announcement";
    case "chat_message": return "Message";
    case "task_assigned": return "Task assigned";
    case "course_assigned": return "Course assigned";
  }
}
