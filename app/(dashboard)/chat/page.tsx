import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getAllChatReads, getChannelMembersForDisplay, getChannelMessagesForUser, getChannelReads, listArchivedChannelsForSystemAdmin, listChannelsForUser, markChannelDelivered } from "@/lib/chatStore";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { normalizeEmail } from "@/lib/announcements";
import { ChatClient } from "./chat-client";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ c?: string; view?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.role;
  const email = session.user.email || "";
  const params = await searchParams;
  const viewArchive = params.view === "archive" && role === "system_admin";

  const [channels, archived, users, reads] = await Promise.all([
    listChannelsForUser({ email, role, assignedRounds: session.user.assignedRounds || [] }).catch(() => []),
    viewArchive ? listArchivedChannelsForSystemAdmin().catch(() => []) : Promise.resolve([]),
    getSystemUsers().catch(() => []),
    getAllChatReads().catch(() => []),
  ]);

  const safeUsers = users.map(toSafeUser).map((u) => ({ email: u.email, name: u.name || u.email, role: u.role, avatar: u.avatar || "" }));
  const activeList = viewArchive ? archived : channels;
  const selectedId = params.c && activeList.some((c) => c.id === params.c) ? params.c : (activeList[0]?.id || "");
  const selected = selectedId ? await getChannelMessagesForUser(selectedId, { email, role, assignedRounds: session.user.assignedRounds || [] }).catch(() => ({ error: "Failed" as const })) : null;
  if (selectedId && selected && "channel" in selected) { try { await markChannelDelivered(selectedId, email); } catch {} }
  const selectedChannel = selected && "channel" in selected ? (selected.channel ?? null) : null;
  const [channelMembers, channelReads] = selectedChannel
    ? await Promise.all([
        getChannelMembersForDisplay(selectedChannel).catch(() => ({ members: [], note: undefined })),
        getChannelReads(selectedChannel.id).catch(() => []),
      ])
    : [{ members: [], note: undefined }, [] as Array<{ channelId: string; email: string; lastReadAt: string }>];

  const myEmail = normalizeEmail(email);
  const readMap = new Map(reads.filter((r) => r.email === myEmail).map((r) => [r.channelId, r.lastReadAt]));

  return (
    <DashboardShell role={role} name={session.user.name} title={viewArchive ? "Chat Archive" : "Chat"}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--muted)]">
          {viewArchive ? "Hidden/finished course & task chats are archived here (not deleted)." : "Course, round, task, role, DM, and custom group chats."}
        </p>
      </div>
      <ChatClient
        channels={channels}
        archivedChannels={archived}
        selectedChannelId={selectedId}
        selectedChannel={selectedChannel}
        messages={selected && "messages" in selected ? (selected.messages ?? []) : []}
        reactions={selected && "reactions" in selected ? ((selected as { reactions?: Array<{ id:string; channelId:string; messageId:string; email:string; emoji:string; createdAt:string }> }).reactions ?? []) : []}
        users={safeUsers}
        currentEmail={email}
        currentRole={role}
        readMapEntries={[...readMap.entries()]}
        viewArchive={viewArchive}
        channelMembers={channelMembers.members}
        channelMembersNote={channelMembers.note}
        channelReadEntries={channelReads.map((r) => [r.email, r.lastReadAt, (r as { lastDeliveredAt?: string }).lastDeliveredAt || ""] as [string, string, string])}
      />
    </DashboardShell>
  );
}
