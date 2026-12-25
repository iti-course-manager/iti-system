/**
 * Chat model (pure/import-clean).
 */
import type { UserRole } from "@/lib/types";

export type ChatChannelType = "role_group" | "course" | "round" | "task" | "custom" | "dm";
export type ChatChannelStatus = "active" | "hidden";

export type ChatChannel = {
  id: string;
  key: string;
  type: ChatChannelType;
  title: string;
  status: ChatChannelStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // meta
  course?: string;
  round?: string;
  taskId?: string;
  // for custom groups
  memberEmails: string[]; // normalized
  memberRoles: UserRole[]; // dynamic role audience (optional)
};

export type ChatMessage = {
  id: string;
  channelId: string;
  senderEmail: string;
  senderName: string;
  senderRole: UserRole | "";
  body: string;
  createdAt: string;
  editedAt: string;
  deletedAt: string;
};

export type ChatRead = { channelId: string; email: string; lastReadAt: string; lastDeliveredAt?: string };

export type ChatReaction = {
  id: string;
  channelId: string;
  messageId: string;
  email: string;
  emoji: string;
  createdAt: string;
};

export const CHAT_CHANNELS_TAB = "ChatChannels";
export const CHAT_MESSAGES_TAB = "ChatMessages";
export const CHAT_READS_TAB = "ChatReads";
export const CHAT_REACTIONS_TAB = "ChatReactions";

export const CHAT_CHANNEL_HEADERS = ["Id","Key","Type","Title","Status","CreatedBy","CreatedAt","UpdatedAt","Course","Round","TaskId","MemberEmailsJSON","MemberRolesJSON"] as const;
export const CHAT_MESSAGE_HEADERS = ["Id","ChannelId","SenderEmail","SenderName","SenderRole","Body","CreatedAt","EditedAt","DeletedAt"] as const;
export const CHAT_READ_HEADERS = ["ChannelId","Email","LastReadAt","LastDeliveredAt"] as const;
export const CHAT_REACTION_HEADERS = ["Id","ChannelId","MessageId","Email","Emoji","CreatedAt"] as const;

export function normEmail(v: unknown): string { return String(v || "").trim().toLowerCase(); }
export function normRoles(v: unknown): UserRole[] {
  const allowed = new Set<UserRole>(["system_admin","admin","instructor","coordinator"]);
  const arr = Array.isArray(v) ? v : [];
  return [...new Set(arr.map((x) => String(x).trim() as UserRole).filter((r) => allowed.has(r)))];
}
export function normEmails(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : String(v || "").split(",");
  return [...new Set(arr.map(normEmail).filter(Boolean))];
}

export function isStaffRole(role: UserRole): boolean {
  return role === "system_admin" || role === "admin" || role === "instructor" || role === "coordinator";
}

export function roleGroupMembersForKey(key: string): UserRole[] {
  if (key === "role:coordination") return ["system_admin","admin","instructor","coordinator"];
  if (key === "role:instruction") return ["system_admin","admin","instructor"];
  if (key === "role:admins") return ["system_admin","admin"];
  return [];
}

export function roleGroupTitle(key: string): string {
  if (key === "role:coordination") return "Coordination (Everyone)";
  if (key === "role:instruction") return "Instruction (Admins + Instructors)";
  if (key === "role:admins") return "Admins";
  return key;
}

export function dmKey(emailA: string, emailB: string): string {
  const [a,b] = [normEmail(emailA), normEmail(emailB)].sort();
  return `dm:${a}::${b}`;
}

export function parseChannelRow(row: string[]): ChatChannel | null {
  const id = String(row[0]||"").trim();
  const key = String(row[1]||"").trim();
  const type = String(row[2]||"").trim() as ChatChannelType;
  if (!id || !key || !type) return null;
  let memberEmails: string[] = []; let memberRoles: UserRole[] = [];
  try { memberEmails = normEmails(JSON.parse(String(row[11]||"[]"))); } catch { memberEmails = normEmails(String(row[11]||"")); }
  try { memberRoles = normRoles(JSON.parse(String(row[12]||"[]"))); } catch { memberRoles = normRoles(String(row[12]||"")); }
  return {
    id, key, type,
    title: String(row[3]||"").trim() || key,
    status: (String(row[4]||"active").trim() as ChatChannelStatus) === "hidden" ? "hidden" : "active",
    createdBy: normEmail(row[5]),
    createdAt: String(row[6]||""),
    updatedAt: String(row[7]||""),
    course: String(row[8]||"").trim(),
    round: String(row[9]||"").trim(),
    taskId: String(row[10]||"").trim(),
    memberEmails,
    memberRoles,
  };
}

export function serializeChannel(c: ChatChannel): string[] {
  return [c.id,c.key,c.type,c.title,c.status,c.createdBy,c.createdAt,c.updatedAt,c.course||"",c.round||"",c.taskId||"",JSON.stringify(c.memberEmails||[]),JSON.stringify(c.memberRoles||[])];
}

export function parseMessageRow(row: string[]): ChatMessage | null {
  const id = String(row[0]||"").trim();
  const channelId = String(row[1]||"").trim();
  if (!id || !channelId) return null;
  return {
    id, channelId,
    senderEmail: normEmail(row[2]),
    senderName: String(row[3]||""),
    senderRole: (String(row[4]||"").trim() as UserRole | ""),
    body: String(row[5]||""),
    createdAt: String(row[6]||""),
    editedAt: String(row[7]||""),
    deletedAt: String(row[8]||""),
  };
}

export function serializeMessage(m: ChatMessage): string[] {
  return [m.id,m.channelId,m.senderEmail,m.senderName,m.senderRole,m.body,m.createdAt,m.editedAt,m.deletedAt];
}

export function parseChatReadRow(row: string[]): ChatRead | null {
  const channelId = String(row[0]||"").trim();
  const email = normEmail(row[1]);
  if (!channelId || !email) return null;
  return { channelId, email, lastReadAt: String(row[2]||""), lastDeliveredAt: String(row[3]||"") };
}


export function computeReadReceipt(input: {
  mine: boolean;
  messageCreatedAt: string;
  senderEmail: string;
  otherMemberEmails: string[];
  readByEmail: Record<string, string | undefined>;
}): { text: string; tone: "muted" | "read"; title: string } | null {
  if (!input.mine) return null;
  const others = [...new Set(input.otherMemberEmails.map(normEmail).filter((e) => e && e !== normEmail(input.senderEmail)))];
  if (others.length === 0) return { text: "✓", tone: "muted", title: "Sent" };
  const readCount = others.filter((e) => {
    const at = String(input.readByEmail[e] || "");
    return Boolean(at && input.messageCreatedAt && at >= input.messageCreatedAt);
  }).length;
  if (readCount >= others.length) return { text: "✓✓", tone: "read", title: "Read" };
  if (readCount > 0) return { text: "✓✓", tone: "muted", title: `Read by ${readCount}` };
  return { text: "✓", tone: "muted", title: "Sent" };
}


export function parseChatReactionRow(row: string[]): ChatReaction | null {
  const id = String(row[0]||"").trim();
  const channelId = String(row[1]||"").trim();
  const messageId = String(row[2]||"").trim();
  const email = normEmail(row[3]);
  const emoji = String(row[4]||"").trim();
  if (!id || !channelId || !messageId || !email || !emoji) return null;
  return { id, channelId, messageId, email, emoji, createdAt: String(row[5]||"") };
}
