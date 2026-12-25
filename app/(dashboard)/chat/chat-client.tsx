"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Download, Lock, MessageCircle, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatChannel, ChatMessage } from "@/lib/chat";
import { computeReadReceipt } from "@/lib/chat";
import { archiveCustomGroupAction, createCustomGroupAction, deleteDmAction, exportChatArchiveAction, markChatReadAction, sendChatMessageAction, startDmAction, toggleChatReactionAction, updateCustomGroupMembersAction } from "./actions";
import { UserAvatar } from "@/components/ui/user-avatar";
import { avatarUrlFor } from "@/lib/userProfile";

type SimpleUser = { email: string; name: string; role: string; avatar: string };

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
  reactions,
  users,
  currentEmail,
  currentRole,
  readMapEntries,
  viewArchive,
  channelMembers,
  channelMembersNote,
  channelReadEntries,
}: {
  channels: (ChatChannel & { unreadCount?: number })[];
  archivedChannels: (ChatChannel & { unreadCount?: number })[];
  selectedChannelId: string;
  selectedChannel: ChatChannel | null;
  messages: ChatMessage[];
  reactions: Array<{ id: string; channelId: string; messageId: string; email: string; emoji: string; createdAt: string }>;
  users: SimpleUser[];
  currentEmail: string;
  currentRole: string;
  readMapEntries: [string, string][];
  viewArchive: boolean;
  channelMembers: Array<{ email: string; name: string; role: string; avatar: string; kind: "member" | "role_access" | "admin_access"; lastReadAt?: string; lastDeliveredAt?: string }>;
  channelMembersNote?: string;
  channelReadEntries: [string, string, string][];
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
  const [showInfoChannelId, setShowInfoChannelId] = useState<string | null>(null);
  const [editMembers, setEditMembers] = useState<string[]>([]);
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [receiptMsgId, setReceiptMsgId] = useState<string | null>(null);
  const [reactMsgId, setReactMsgId] = useState<string | null>(null);
  const [chatQuery, setChatQuery] = useState("");
  const [chatTypeFilter, setChatTypeFilter] = useState<"all" | "unread" | "dm" | "custom" | "round" | "course" | "task" | "role_group">("all");
  const QUICK_EMOJIS = ["👍","❤️","😂","😮","😢","🔥"];
  void readMapEntries;
  const isAdmin = currentRole === "admin" || currentRole === "system_admin";
  const isSysAdmin = currentRole === "system_admin";
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase().trim(), u]));
  const showInfo = showInfoChannelId === selectedChannelId;

  useEffect(() => {
    if (!reactMsgId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setReactMsgId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reactMsgId]);

  useEffect(() => {
    if (!selectedChannelId) return;
    let cancelled = false;
    void (async () => {
      await markChatReadAction(selectedChannelId);
      if (!cancelled) router.refresh();
    })();
    return () => { cancelled = true; };
  }, [selectedChannelId, router]);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    let t: ReturnType<typeof setTimeout> | null = null;
    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.type !== "chat-message") return;
        if (selectedChannelId && data.channelId && data.channelId !== selectedChannelId) return;
        if (t) clearTimeout(t);
        t = setTimeout(() => router.refresh(), 250);
      } catch {}
    };
    return () => { if (t) clearTimeout(t); es.close(); };
  }, [router, selectedChannelId]);



  const visibleList = (viewArchive ? archivedChannels : channels).filter((c) => {
    const q = chatQuery.toLowerCase().trim();
    if (q) {
      const hay = `${c.title} ${c.type} ${c.course || ""} ${c.round || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (chatTypeFilter === "unread") return (c.unreadCount || 0) > 0;
    if (chatTypeFilter !== "all") return c.type === chatTypeFilter;
    return true;
  });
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
        {isAdmin && (
          <Button type="button" variant="outline" onClick={() => setShowNew(showNew === "dm" ? null : "dm")}>
            <MessageCircle className="h-4 w-4" /> New DM
          </Button>
        )}
        {isAdmin && (
          <Button type="button" variant="outline" onClick={() => setShowNew(showNew === "group" ? null : "group")}>
            <Plus className="h-4 w-4" /> New group
          </Button>
        )}
      </div>

      {showNew === "dm" && isAdmin && (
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
          <div className="space-y-2 px-1">
            <input className="field-dark w-full" placeholder="Search chats..." value={chatQuery} onChange={(e) => setChatQuery(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {([
                ["all","All"],
                ["unread","Unread"],
                ["dm","DMs"],
                ["custom","Groups"],
                ["round","Rounds"],
                ["course","Courses"],
                ["task","Tasks"],
                ["role_group","Roles"],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setChatTypeFilter(key)} className={`rounded-full border px-2.5 py-1 text-[10px] ${chatTypeFilter === key ? "border-itiAccent/40 bg-itiAccent/15 text-[var(--theme-accent)]" : "border-[var(--border-subtle)] text-[var(--muted)] hover:text-[var(--text)]"}`}>
                  {label}
                </button>
              ))}
            </div>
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
                <div className="flex items-center gap-2 justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <button type="button" onClick={() => { setEditMembers(selectedChannel.memberEmails || []); setEditRoles(selectedChannel.memberRoles || []); setShowInfoChannelId(selectedChannelId); }} className="text-left hover:underline decoration-[var(--theme-accent)]/40 underline-offset-4 min-w-0">
                      <h3 className="text-sm font-bold text-[var(--text)] truncate">{selectedChannel.title}</h3>
                    </button>
                    {selectedChannel.status === "hidden" && <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">Archived / hidden</span>}
                  </div>
                  {isAdmin && selectedChannel.type === "dm" && (
                    <div className="flex items-center gap-1 shrink-0">
                      {selectedChannel.status !== "hidden" && (
                        <Button type="button" variant="ghost" className="text-amber-300 hover:text-amber-200" disabled={isPending} onClick={() => {
                          if (!window.confirm("Close this DM? It will be archived (history kept).")) return;
                          startTransition(async () => {
                            const res = await archiveCustomGroupAction({ channelId: selectedChannel.id });
                            if (!res.success) { setMsg(res.error || "Failed to close DM."); return; }
                            setMsg("DM closed.");
                            router.push("/chat");
                            router.refresh();
                          });
                        }}>Close DM</Button>
                      )}
                      <Button type="button" variant="ghost" className="text-rose-300 hover:text-rose-200" disabled={isPending} onClick={() => {
                        if (!window.confirm("Delete this DM permanently? Messages will be removed.")) return;
                        startTransition(async () => {
                          const res = await deleteDmAction({ channelId: selectedChannel.id });
                          if (!res.success) { setMsg(res.error || "Failed to delete DM."); return; }
                          setMsg("DM deleted.");
                          router.push("/chat");
                          router.refresh();
                        });
                      }}>Delete DM</Button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  <button type="button" onClick={() => { setEditMembers(selectedChannel.memberEmails || []); setEditRoles(selectedChannel.memberRoles || []); setShowInfoChannelId(selectedChannelId); }} className="hover:text-[var(--text)]">
                    {selectedChannel.type}{selectedChannel.course ? ` · ${selectedChannel.course}` : ""}{selectedChannel.round ? ` · ${selectedChannel.round}` : ""} · {channelMembers.length} member{channelMembers.length === 1 ? "" : "s"}
                  </button>
                </p>
              </div>

              {showInfo && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Channel details" onClick={() => setShowInfoChannelId(null)}>
                  <div className="glass-panel hud-brackets w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4 sm:p-5" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">Channel details</p>
                        <h3 className="mt-1 text-lg font-bold text-[var(--text)]">{selectedChannel.title}</h3>
                        <p className="mt-1 text-xs text-[var(--muted)]">{selectedChannel.type}{selectedChannel.course ? ` · ${selectedChannel.course}` : ""}{selectedChannel.round ? ` · ${selectedChannel.round}` : ""}{selectedChannel.status === "hidden" ? " · archived" : ""}</p>
                      </div>
                      <button type="button" onClick={() => setShowInfoChannelId(null)} className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]">Close</button>
                    </div>
                    {channelMembersNote && <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-[var(--muted)]">{channelMembersNote}</p>}
                    <div className="mt-4">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Members ({channelMembers.length})</p>
                      <div className="max-h-48 sm:max-h-64 space-y-2 overflow-auto pr-1">
                        {channelMembers.length === 0 ? <p className="text-sm text-[var(--muted)]">No members to show.</p> : channelMembers.map((m) => (
                          <div key={m.email} className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] px-3 py-2">
                            <UserAvatar src={avatarUrlFor(m.avatar)} name={m.name} email={m.email} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-[var(--text)]">{m.name}</p>
                              <p className="truncate text-[11px] text-[var(--muted)]">{m.email}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">{m.role || "member"}</p>
                              {m.kind !== "member" && <p className="text-[10px] text-[var(--muted)]">{m.kind === "admin_access" ? "admin access" : "role access"}</p>}
                              {m.lastReadAt && <p className="text-[10px] text-emerald-300/80" title={m.lastReadAt}>seen {new Date(m.lastReadAt).toLocaleString()}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {isAdmin && selectedChannel.type === "custom" && (
                      <div className="mt-5 border-t border-[var(--border-subtle)] pt-4 space-y-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Manage members</p>
                        <div>
                          <p className="mb-2 text-[11px] text-[var(--muted)]">Role access</p>
                          <div className="flex flex-wrap gap-2">
                            {["system_admin","admin","instructor","coordinator"].map((r) => (
                              <button key={r} type="button" onClick={() => setEditRoles((prev) => prev.includes(r) ? prev.filter(x=>x!==r) : [...prev,r])} className={`rounded-full border px-3 py-1.5 text-xs ${editRoles.includes(r) ? "border-itiAccent/40 bg-itiAccent/15 text-[var(--theme-accent)]" : "border-[var(--border-subtle)] text-[var(--muted)]"}`}>{r}</button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="mb-2 text-[11px] text-[var(--muted)]">People</p>
                          <div className="max-h-40 sm:max-h-52 overflow-auto rounded-xl border border-[var(--border-subtle)] p-2 space-y-1">
                            {users.map((u) => {
                              const email = u.email.toLowerCase();
                              const checked = editMembers.includes(email);
                              return (
                                <label key={u.email} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text)] hover:bg-white/[0.03]">
                                  <input type="checkbox" checked={checked} onChange={() => setEditMembers((prev)=> checked ? prev.filter(x=>x!==email) : [...prev,email])} />
                                  <span className="truncate">{u.name}</span>
                                  <span className="ml-auto text-[10px] text-[var(--muted)]">{u.role}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button type="button" variant="ghost" disabled={isPending} className="text-rose-300 hover:text-rose-200" onClick={() => {
                            if (!window.confirm("Delete this custom group? It will be archived (chat history kept).")) return;
                            startTransition(async () => {
                              const res = await archiveCustomGroupAction({ channelId: selectedChannel.id });
                              if (!res.success) { setMsg(res.error || "Failed to delete group."); return; }
                              setShowInfoChannelId(null);
                              setMsg("Group archived.");
                              router.push("/chat");
                              router.refresh();
                            });
                          }}>Delete group</Button>
                          <Button type="button" disabled={isPending} onClick={() => {
                            startTransition(async () => {
                              const res = await updateCustomGroupMembersAction({ channelId: selectedChannel.id, memberEmails: editMembers, memberRoles: editRoles });
                              if (!res.success) { setMsg(res.error || "Failed to update members."); return; }
                              setMsg("Members updated.");
                              router.refresh();
                            });
                          }}>Save members</Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {receiptMsgId && (() => {
                const msg = messages.find((x) => x.id === receiptMsgId);
                if (!msg) return null;
                const others = channelMembers.filter((mem) => mem.email.toLowerCase().trim() !== (msg.senderEmail || "").toLowerCase().trim());
                const read = others.filter((mem) => { const at = String((channelReadEntries.find(([e]) => e.toLowerCase().trim() === mem.email.toLowerCase().trim()) || [])[1] || ""); return at && msg.createdAt && at >= msg.createdAt; });
                const delivered = others.filter((mem) => { const at = String((channelReadEntries.find(([e]) => e.toLowerCase().trim() === mem.email.toLowerCase().trim()) || [])[2] || ""); return at && msg.createdAt && at >= msg.createdAt && !read.some((r)=>r.email===mem.email); });
                const pending = others.filter((mem) => !read.some((r)=>r.email===mem.email) && !delivered.some((r)=>r.email===mem.email));
                const Row = ({ m }: { m: typeof others[number] }) => (
                  <div key={m.email} className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] px-2.5 py-2">
                    <UserAvatar src={avatarUrlFor(m.avatar)} name={m.name} email={m.email} size="sm" />
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-[var(--text)]">{m.name}</p><p className="truncate text-[10px] text-[var(--muted)]">{m.email}</p></div>
                  </div>
                );
                return (
                  <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Message info" onClick={() => setReceiptMsgId(null)}>
                    <div className="glass-panel hud-brackets w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4 sm:p-5" onClick={(e)=>e.stopPropagation()}>
                      <div className="flex items-start justify-between gap-3">
                        <div><p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">Message info</p><p className="mt-1 text-xs text-[var(--muted)]">{msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ""}</p>
                        <p className="mt-1 text-[10px] text-[var(--muted)]/80">“Received” means the channel was opened/fetched by that user (timestamp-based, not device delivery ACK).</p></div>
                        <button type="button" onClick={() => setReceiptMsgId(null)} className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]">Close</button>
                      </div>
                      <div className="mt-4 space-y-4">
                        <div><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">Read by ({read.length})</p><div className="space-y-2">{read.length ? read.map((m)=> <Row key={m.email} m={m} />) : <p className="text-xs text-[var(--muted)]">No one yet.</p>}</div></div>
                        <div><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-sky-300">Received / delivered ({delivered.length})</p><div className="space-y-2">{delivered.length ? delivered.map((m)=> <Row key={m.email} m={m} />) : <p className="text-xs text-[var(--muted)]">No one yet.</p>}</div></div>
                        <div><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Not received yet ({pending.length})</p><div className="space-y-2">{pending.length ? pending.map((m)=> <Row key={m.email} m={m} />) : <p className="text-xs text-[var(--muted)]">Everyone has received it.</p>}</div></div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex-1 space-y-3 overflow-auto p-4">
                {messages.length === 0 ? <p className="text-sm text-[var(--muted)]">No messages yet.</p> : messages.map((m) => {
                  const mine = m.senderEmail.toLowerCase() === currentEmail.toLowerCase();
                  const sender = userByEmail.get((m.senderEmail || "").toLowerCase().trim());
                  const avatarSrc = avatarUrlFor(sender?.avatar);
                  const senderName = m.senderName || sender?.name || m.senderEmail;
                  const receipt = computeReadReceipt({
                    mine,
                    messageCreatedAt: m.createdAt,
                    senderEmail: m.senderEmail,
                    otherMemberEmails: channelMembers.map((mem) => mem.email),
                    readByEmail: Object.fromEntries(channelReadEntries.map(([e, r]) => [e, r])),
                  });
                  const tick = receipt ? { text: receipt.text, cls: receipt.tone === "read" ? "text-sky-400" : "text-[var(--muted)]", title: receipt.title } : null;
                  return (
                    <div key={m.id} className={`group flex max-w-[85%] items-start gap-2 ${mine ? "ml-auto flex-row-reverse" : ""}`}>
                      <UserAvatar src={avatarSrc} name={senderName} email={m.senderEmail} size="sm" className="mt-0.5" />
                      <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                        <div
                          className={`relative rounded-2xl px-3 py-2 ${mine ? "bg-itiAccent/15 ring-1 ring-itiAccent/25" : "bg-white/[0.04] ring-1 ring-white/10"}`}
                          onContextMenu={(e) => { e.preventDefault(); setReactMsgId((v) => v === m.id ? null : m.id); }}
                        >
                          <button
                            type="button"
                            title="React"
                            onClick={() => setReactMsgId((v) => v === m.id ? null : m.id)}
                            className={`absolute -top-3 ${mine ? "-left-2" : "-right-2"} inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--panel-solid)] text-[13px] text-[var(--muted)] shadow-sm opacity-70 sm:opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--text)] focus:opacity-100`}
                          >
                            +
                          </button>
                          <div className={`flex items-baseline gap-2 ${mine ? "justify-end" : ""}`}>
                            <span className="text-[11px] font-semibold text-[var(--text)]">{senderName}</span>
                            <button type="button" onClick={() => setReceiptMsgId(m.id)} className="text-[10px] text-[var(--muted)] hover:text-[var(--text)] underline-offset-2 hover:underline" title="Message info">{m.createdAt ? new Date(m.createdAt).toLocaleString() : ""}</button>
                            {tick && <button type="button" onClick={() => setReceiptMsgId(m.id)} className={`text-[11px] font-semibold ${tick.cls}`} title={tick.title} aria-label={tick.title}>{tick.text}</button>}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]/90">{m.body}</p>
                        </div>

                        {reactMsgId === m.id && selectedChannel && (
                          <div className={`mt-1 inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--panel-solid)] px-2 py-1 shadow-xl ${mine ? "self-end" : "self-start"}`}>
                            {QUICK_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                title={emoji}
                                disabled={isPending}
                                onClick={() => {
                                  const channelId = selectedChannel.id;
                                  startTransition(async () => {
                                    const res = await toggleChatReactionAction({ channelId, messageId: m.id, emoji });
                                    if (!res.success) { setMsg(res.error || "Failed to react."); return; }
                                    setMsg(null);
                                    setReactMsgId(null);
                                    router.refresh();
                                  });
                                }}
                                className="rounded-full px-1.5 py-1 text-lg leading-none transition-transform hover:scale-125 hover:bg-white/[0.06] disabled:opacity-60"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {(() => {
                          const msgReactions = reactions.filter((r) => r.messageId === m.id);
                          const grouped = [...new Set(msgReactions.map((r)=>r.emoji))].map((emoji) => {
                            const reactors = msgReactions.filter((r)=>r.emoji===emoji);
                            const names = reactors.map((r) => {
                              const em = r.email.toLowerCase();
                              if (em === currentEmail.toLowerCase()) return "You";
                              return userByEmail.get(em)?.name || r.email;
                            });
                            return {
                              emoji,
                              count: reactors.length,
                              mine: reactors.some((r)=>r.email.toLowerCase()===currentEmail.toLowerCase()),
                              names,
                              title: names.join(", "),
                            };
                          });
                          if (grouped.length === 0) return null;
                          return (
                            <div className={`mt-1 flex flex-wrap gap-1 ${mine ? "justify-end" : "justify-start"}`}>
                              {grouped.map((g) => (
                                <div key={g.emoji} className="group/react relative">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    title={g.title}
                                    onClick={() => {
                                      if (!selectedChannel) return;
                                      startTransition(async () => {
                                        const res = await toggleChatReactionAction({ channelId: selectedChannel.id, messageId: m.id, emoji: g.emoji });
                                        if (!res.success) { setMsg(res.error || "Failed to react."); return; }
                                        setMsg(null);
                                        router.refresh();
                                      });
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] shadow-sm transition-colors ${g.mine ? "border-itiAccent/40 bg-itiAccent/15 text-[var(--text)]" : "border-[var(--border-subtle)] bg-[var(--panel-solid)] text-[var(--text)] hover:bg-white/[0.06]"}`}
                                  >
                                    <span>{g.emoji}</span>
                                    {g.count > 1 ? <span className="text-[10px] text-[var(--muted)]">{g.count}</span> : null}
                                  </button>
                                  <div className={`pointer-events-none absolute top-full z-30 mt-2 hidden min-w-[140px] max-w-[220px] rounded-lg border border-[var(--border-subtle)] bg-[var(--panel-solid)] px-2.5 py-2 text-[11px] text-[var(--text)] shadow-xl group-hover/react:block ${mine ? "right-0" : "left-0"}`}>
                                    <p className="mb-1 font-semibold">{g.emoji} {g.count}</p>
                                    <div className="space-y-0.5 text-[var(--muted)]">
                                      {g.names.map((name, i) => <p key={name + i} className="truncate">{name}</p>)}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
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
