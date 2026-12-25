"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Download, Lock, MessageCircle, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatChannel, ChatMessage } from "@/lib/chat";
import { createCustomGroupAction, exportChatArchiveAction, markChatReadAction, sendChatMessageAction, startDmAction } from "./actions";

type SimpleUser = { email: string; name: string; role: string };

const GROUP_LABELS: Record<string, string> = {
  role_group: "Role groups",
  course: "Course groups",
  round: "Round groups",
  task: "Task groups",
  custom: "Custom groups",
  dm: "Direct messages",
};

export function ChatClient({
  channels,
  archivedChannels,
  selectedChannelId,
  selectedChannel,
  messages,
  users,
  currentEmail,
  currentRole,
  readMapEntries,
  viewArchive,
}: {
  channels: ChatChannel[];
  archivedChannels: ChatChannel[];
  selectedChannelId: string;
  selectedChannel: ChatChannel | null;
  messages: ChatMessage[];
  users: SimpleUser[];
  currentEmail: string;
  currentRole: string;
  readMapEntries: [string, string][];
  viewArchive: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [showNew, setShowNew] = useState<"dm" | "group" | null>(null);
  const [dmTarget, setDmTarget] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [groupRoles, setGroupRoles] = useState<string[]>([]);
  void readMapEntries;
  const isAdmin = currentRole === "admin" || currentRole === "system_admin";
  const isSysAdmin = currentRole === "system_admin";

  useEffect(() => {
    if (!selectedChannelId) return;
    void markChatReadAction(selectedChannelId);
  }, [selectedChannelId]);

  const visibleList = viewArchive ? archivedChannels : channels;
  const grouped = useMemo(() => {
    const order = ["role_group", "course", "round", "task", "custom", "dm"];
    return order.map((type) => ({ type, items: visibleList.filter((c) => c.type === type) })).filter((g) => g.items.length > 0);
  }, [visibleList]);

  function openChannel(id: string) {
    const qp = new URLSearchParams();
    qp.set("c", id);
    if (viewArchive) qp.set("view", "archive");
    router.push(`/chat?${qp.toString()}`);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedChannelId || !body.trim()) return;
    setMsg(null);
    startTransition(async () => {
      const res = await sendChatMessageAction({ channelId: selectedChannelId, body });
      if (!res.success) { setMsg(res.error || "Failed to send."); return; }
      setBody("");
      router.refresh();
    });
  }

  async function createDm() {
    const target = users.find((u) => u.email.toLowerCase() === dmTarget.toLowerCase());
    if (!target) { setMsg("Select a person."); return; }
    startTransition(async () => {
      const res = await startDmAction({ targetEmail: target.email, targetName: target.name });
      if (!res.success) { setMsg(("error" in res ? res.error : undefined) || "Failed to create DM."); return; }
      setShowNew(null); setDmTarget("");
      if ("channel" in res && res.channel?.id) router.push(`/chat?c=${res.channel.id}`);
      router.refresh();
    });
  }

  async function createGroup() {
    startTransition(async () => {
      const res = await createCustomGroupAction({ title: groupTitle, memberEmails: groupMembers, memberRoles: groupRoles });
      if (!res.success) { setMsg(("error" in res ? res.error : undefined) || "Failed to create group."); return; }
      setShowNew(null); setGroupTitle(""); setGroupMembers([]); setGroupRoles([]);
      if ("channel" in res && res.channel?.id) router.push(`/chat?c=${res.channel.id}`);
      router.refresh();
    });
  }

  async function downloadArchive() {
    startTransition(async () => {
      const res = await exportChatArchiveAction();
      if (!res.success) { setMsg(("error" in res ? res.error : undefined) || "Export failed."); return; }
      const data = "data" in res ? res.data : null;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "chat-archive.json"; a.click();
      URL.revokeObjectURL(url);
    });
  }


  return (
    <div className="space-y-4">
      {msg && <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-2 text-sm text-rose-300">{msg}</div>}

      <div className="flex flex-wrap items-center gap-2">
        {isSysAdmin && (
          <Button type="button" variant="outline" onClick={() => router.push(viewArchive ? "/chat" : "/chat?view=archive")}>
            <Archive className="h-4 w-4" /> {viewArchive ? "Back to active chats" : "Archived chats"}
          </Button>
        )}
        {isSysAdmin && viewArchive && (
          <Button type="button" variant="outline" onClick={downloadArchive} disabled={isPending}>
            <Download className="h-4 w-4" /> Download archive (JSON)
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => setShowNew(showNew === "dm" ? null : "dm")}>
          <MessageCircle className="h-4 w-4" /> New DM
        </Button>
        {isAdmin && (
          <Button type="button" variant="outline" onClick={() => setShowNew(showNew === "group" ? null : "group")}>
            <Plus className="h-4 w-4" /> New group
          </Button>
        )}
      </div>

      {showNew === "dm" && (
        <div className="glass-panel p-4 flex flex-wrap items-end gap-3">
          <label className="block min-w-[260px] flex-1">
            <span className="mb-1 block text-[11px] text-[var(--muted)]">Start DM with</span>
            <select className="field-dark" value={dmTarget} onChange={(e) => setDmTarget(e.target.value)}>
              <option value="">Select person...</option>
              {users.filter((u) => u.email.toLowerCase() !== currentEmail.toLowerCase()).map((u) => <option key={u.email} value={u.email}>{u.name} ({u.role})</option>)}
            </select>
          </label>
          <Button type="button" onClick={createDm} disabled={isPending}>Start</Button>
        </div>
      )}

      {showNew === "group" && isAdmin && (
        <div className="glass-panel p-4 space-y-3">
          <input className="field-dark" placeholder="Group name" value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} />
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Role members</p>
            <div className="flex flex-wrap gap-2">
              {["system_admin","admin","instructor","coordinator"].map((r) => (
                <button key={r} type="button" onClick={() => setGroupRoles((prev) => prev.includes(r) ? prev.filter(x=>x!==r) : [...prev,r])} className={`rounded-full border px-3 py-1.5 text-xs ${groupRoles.includes(r) ? "border-itiAccent/40 bg-itiAccent/15 text-[var(--theme-accent)]" : "border-[var(--border-subtle)] text-[var(--muted)]"}`}>{r}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">People</p>
            <div className="max-h-40 overflow-auto rounded-xl border border-[var(--border-subtle)] p-2 space-y-1">
              {users.map((u) => (
                <label key={u.email} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text)] hover:bg-white/[0.03]">
                  <input type="checkbox" checked={groupMembers.includes(u.email.toLowerCase())} onChange={() => { const e=u.email.toLowerCase(); setGroupMembers((prev)=>prev.includes(e)?prev.filter(x=>x!==e):[...prev,e]); }} />
                  <span className="truncate">{u.name}</span><span className="ml-auto text-[10px] text-[var(--muted)]">{u.role}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="button" onClick={createGroup} disabled={isPending || !groupTitle.trim()}>Create group</Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] min-h-[60vh]">
        <div className="glass-panel p-3 space-y-3 overflow-auto">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[var(--text)]">{viewArchive ? "Archived channels" : "Channels"}</h2>
            <span className="text-[11px] text-[var(--muted)]">{visibleList.length}</span>
          </div>
          {grouped.length === 0 ? <p className="px-2 py-6 text-sm text-[var(--muted)]">No channels.</p> : grouped.map((g) => (
            <div key={g.type}>
              <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">{GROUP_LABELS[g.type] || g.type}</p>
              <div className="space-y-1">
                {g.items.map((c) => {
                  const active = c.id === selectedChannelId;
                  return (
                    <button key={c.id} type="button" onClick={() => openChannel(c.id)} className={`w-full rounded-xl px-3 py-2 text-left transition-colors ${active ? "bg-itiAccent/12 ring-1 ring-inset ring-itiAccent/30" : "hover:bg-white/[0.04]"}`}>
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-[var(--text)]">{c.title}</span>
                        {c.status === "hidden" && <Lock className="h-3 w-3 text-[var(--muted)]" />}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[var(--muted)]">{c.type}{c.round ? ` · ${c.round}` : ""}{c.course && c.type==="course" ? ` · ${c.course}` : ""}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="glass-panel flex min-h-[50vh] flex-col">
          {!selectedChannel ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--muted)]">Select a channel.</div>
          ) : (
            <>
              <div className="border-b border-[var(--border-subtle)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--text)]">{selectedChannel.title}</h3>
                  {selectedChannel.status === "hidden" && <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">Archived / hidden</span>}
                </div>
                <p className="text-[11px] text-[var(--muted)]">{selectedChannel.type}{selectedChannel.course ? ` · ${selectedChannel.course}` : ""}{selectedChannel.round ? ` · ${selectedChannel.round}` : ""}</p>
              </div>

              <div className="flex-1 space-y-3 overflow-auto p-4">
                {messages.length === 0 ? <p className="text-sm text-[var(--muted)]">No messages yet.</p> : messages.map((m) => {
                  const mine = m.senderEmail.toLowerCase() === currentEmail.toLowerCase();
                  return (
                    <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 ${mine ? "ml-auto bg-itiAccent/15 ring-1 ring-itiAccent/25" : "bg-white/[0.04] ring-1 ring-white/10"}`}>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[11px] font-semibold text-[var(--text)]">{m.senderName || m.senderEmail}</span>
                        <span className="text-[10px] text-[var(--muted)]">{m.createdAt ? new Date(m.createdAt).toLocaleString() : ""}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]/90">{m.body}</p>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={send} className="border-t border-[var(--border-subtle)] p-3 flex items-end gap-2">
                <textarea className="field-dark min-h-[44px] flex-1" rows={2} placeholder={selectedChannel.status === "hidden" && !isSysAdmin ? "This channel is archived." : "Write a message..."} value={body} onChange={(e) => setBody(e.target.value)} disabled={selectedChannel.status === "hidden" && !isSysAdmin} />
                <Button type="submit" disabled={isPending || !body.trim() || (selectedChannel.status === "hidden" && !isSysAdmin)}><Send className="h-4 w-4" /> Send</Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
