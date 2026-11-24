"use client";

import { useMemo, useState } from "react";
import { addUserAction, reorderUsersAction, updateUserAction, deleteUserAction } from "./actions";
import type { SafeSystemUser } from "@/lib/userProfile";
import { avatarUrlFor, displayNameOf, isTestAccount } from "@/lib/userProfile";
import { formatBirthdate, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import { UserAvatar } from "@/components/ui/user-avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { ArrowDown, ArrowUp, ChevronsUpDown, GripVertical, Trash, Edit2, UserPlus, X, Users } from "lucide-react";

type SortKey = "name" | "role";

// Role hierarchy for sorting (highest privilege first), not alphabetical.
const ROLE_RANK: Record<string, number> = {
  system_admin: 0,
  admin: 1,
  instructor: 2,
  coordinator: 3,
};

function SortHeaderIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  if (!active) {
    return <ChevronsUpDown className="h-3.5 w-3.5 text-zinc-600" />;
  }
  return dir === "asc"
    ? <ArrowUp className="h-3.5 w-3.5 text-itiAccent" />
    : <ArrowDown className="h-3.5 w-3.5 text-itiAccent" />;
}

export function UsersClient({ initialUsers, availableRounds, currentUserRole }: { initialUsers: SafeSystemUser[], availableRounds: string[], currentUserRole: string }) {
  const [users, setUsers] = useState<SafeSystemUser[]>(initialUsers);
  const [sort, setSort] = useState<{ key: SortKey | null; dir: "asc" | "desc" }>({ key: null, dir: "asc" });
  const [dragEmail, setDragEmail] = useState<string | null>(null);
  const [overEmail, setOverEmail] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [activeUser, setActiveUser] = useState<SafeSystemUser | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("coordinator");
  const [assignedRounds, setAssignedRounds] = useState<string[]>([]);
  const [profileName, setProfileName] = useState("");
  const [phone, setPhone] = useState("");
  const [nationalId, setNationalId] = useState("");

  const exempt = isTestAccount(email);
  const phoneCheck = validateEgyptianMobile(phone);
  const idCheck = validateEgyptianNationalId(nationalId);
  const profileValid = exempt || (
    profileName.trim() !== "" && phoneCheck.valid && idCheck.valid
  );
  
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);

  const openAddModal = () => {
    setModalMode("add");
    setActiveUser(null);
    setEmail("");
    setPassword("");
    setRole("coordinator");
    setAssignedRounds([]);
    setProfileName("");
    setPhone("");
    setNationalId("");
    setAvatarUrl(null);
    setAvatarMsg(null);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (user: SafeSystemUser) => {
    setModalMode("edit");
    setActiveUser(user);
    setEmail(user.email);
    setPassword(""); // Keep blank unless they want to change it
    setRole(user.role);
    setAssignedRounds(user.assignedRounds || []);
    setProfileName(user.name);
    setPhone(user.phone);
    setNationalId(user.nationalId);
    setAvatarUrl(avatarUrlFor(user.avatar));
    setAvatarMsg(null);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      if (modalMode === "add") {
        if (!password && currentUserRole === "system_admin") {
          throw new Error("Password is required for new users");
        }
        const res = await addUserAction(email, password || "default123", role, assignedRounds, {
          name: profileName,
          phone,
          nationalId,
        }); // Provide default if not sys admin
        if (!res.success) throw new Error(res.error);

        window.location.reload();
      } else {
        if (!activeUser) return;
        const res = await updateUserAction(activeUser.rowIndex, activeUser.email, email, password || null, role, assignedRounds, {
          name: profileName,
          phone,
          nationalId,
        });
        if (!res.success) throw new Error(res.error);

        window.location.reload();
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "An error occurred";
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  const handleDelete = async (rowIndex: number, userEmail: string) => {
    if (!confirm(`Are you sure you want to delete ${userEmail}?`)) return;
    try {
      const res = await deleteUserAction(rowIndex, userEmail);
      if (!res.success) {
        alert(res.error);
      } else {
        window.location.reload();
      }
    } catch {
      alert("Failed to delete user");
    }
  };

  const toggleSort = (key: SortKey) => {
    setSort((prev) => {
      if (prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return { key: null, dir: "asc" };
    });
  };

  const displayedUsers = useMemo(() => {
    if (!sort.key) return users;
    const sorted = [...users];
    const dir = sort.dir === "asc" ? 1 : -1;
    sorted.sort((a, b) => {
      if (sort.key === "role") {
        const aRank = ROLE_RANK[a.role] ?? 99;
        const bRank = ROLE_RANK[b.role] ?? 99;
        if (aRank !== bRank) return (aRank - bRank) * dir;
        return displayNameOf(a).toLowerCase().localeCompare(displayNameOf(b).toLowerCase()) * dir;
      }
      const aVal = displayNameOf(a).toLowerCase();
      const bVal = displayNameOf(b).toLowerCase();
      if (aVal < bVal) return -dir;
      if (aVal > bVal) return dir;
      return 0;
    });
    return sorted;
  }, [users, sort]);

  const handleDrop = async (targetEmail: string) => {
    if (!dragEmail || dragEmail === targetEmail || isReordering) return;
    const order = displayedUsers.map((u) => u.email);
    const from = order.indexOf(dragEmail);
    const to = order.indexOf(targetEmail);
    if (from === -1 || to === -1) return;
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);

    setSort({ key: null, dir: "asc" });
    setUsers((prev) => {
      const map = new Map(prev.map((u) => [u.email, u]));
      return order.map((email) => map.get(email)!).filter(Boolean);
    });

    setIsReordering(true);
    try {
      const res = await reorderUsersAction(order);
      if (!res.success) {
        alert(res.error || "Failed to save new order");
        window.location.reload();
      }
    } catch {
      alert("Failed to save new order");
      window.location.reload();
    } finally {
      setIsReordering(false);
    }
  };



  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          onClick={openAddModal}
          className="btn-blood h-10 px-4"
        >
          <UserPlus className="h-4 w-4" />
          Add User
        </button>
      </div>

      <div className="glass-panel animate-rise overflow-hidden">
        <div className="overflow-x-auto">
        <table className="table-shell whitespace-nowrap text-left">
          <thead className="border-b border-white/[0.06] bg-black/40 text-xs uppercase text-zinc-500">
              <tr>
                <th className="sticky left-0 z-20 w-[190px] min-w-[190px] border-r border-white/[0.08] bg-[#0b0b0f] px-4 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    title="Sort by name (click again to reverse, third click clears)"
                    className="flex min-h-[44px] items-center gap-1.5 uppercase transition-colors hover:text-zinc-200"
                  >
                    Name <SortHeaderIcon active={sort.key === "name"} dir={sort.dir} />
                  </button>
                </th>
                <th className="sticky left-[190px] z-20 w-[110px] min-w-[110px] border-r border-white/[0.08] bg-[#0b0b0f] px-4 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("role")}
                    title="Sort by role (click again to reverse, third click clears)"
                    className="flex min-h-[44px] items-center gap-1.5 uppercase transition-colors hover:text-zinc-200"
                  >
                    Role <SortHeaderIcon active={sort.key === "role"} dir={sort.dir} />
                  </button>
                </th>
                <th className="bg-black/40 px-4 py-3 font-semibold">Phone</th>
                <th className="bg-black/40 px-4 py-3 font-semibold">Email</th>
                <th className="bg-black/40 px-4 py-3 font-semibold">National ID</th>
                {currentUserRole === "system_admin" && (
                  <th className="bg-black/40 px-4 py-3 font-semibold">Password Status</th>
                )}
                <th className="sticky right-0 z-10 bg-[#131318] px-4 py-3 text-right font-semibold shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.5)]">Actions</th>
              </tr>
          </thead>
          <tbody>
            {displayedUsers.map(user => (
              <tr
                key={user.email}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setDragEmail(user.email);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (overEmail !== user.email) setOverEmail(user.email);
                }}
                onDragLeave={() => {
                  if (overEmail === user.email) setOverEmail(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverEmail(null);
                  handleDrop(user.email);
                }}
                onDragEnd={() => {
                  setDragEmail(null);
                  setOverEmail(null);
                }}
                className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03] ${
                  dragEmail === user.email ? "opacity-40" : ""
                     } ${overEmail === user.email && dragEmail !== user.email ? "bg-itiAccent/10" : ""}`}
              >
                <td className="sticky left-0 z-10 w-[190px] min-w-[190px] border-r border-white/[0.08] bg-[#0d0d12] px-4 py-3 font-medium text-zinc-100">
                  <span className="flex items-center gap-2.5">
                    <span title="Drag to reorder" className="hidden shrink-0 cursor-grab text-zinc-600 transition-colors hover:text-zinc-300 active:cursor-grabbing sm:block">
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <UserAvatar src={avatarUrlFor(user.avatar)} name={displayNameOf(user)} email={user.email} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate" title={displayNameOf(user)}>
                        {displayNameOf(user)}
                      </span>
                      {isTestAccount(user.email) && (
                        <span className="mt-0.5 inline-block rounded border border-white/10 bg-white/[0.05] px-1.5 py-px text-[10px] font-medium text-zinc-500">test</span>
                      )}
                    </span>
                  </span>
                </td>
                <td className="sticky left-[190px] z-10 w-[110px] min-w-[110px] border-r border-white/[0.08] bg-[#0d0d12] px-4 py-3">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    user.role === 'system_admin' ? 'border-rose-500/40 bg-rose-500/15 font-bold text-rose-300 shadow-[0_0_12px_-4px_rgb(225_29_72/0.8)]' :
                    user.role === 'admin' ? 'border-violet-500/30 bg-violet-500/10 text-violet-300' :
                    user.role === 'instructor' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' :
                    'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  }`}>
                    {user.role}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-[13px] text-zinc-400">{user.phone || "—"}</td>
                <td className="px-4 py-3 text-[13px] text-zinc-400">{user.email}</td>
                <td className="px-4 py-3 font-mono text-[13px] text-zinc-400">{user.nationalId || "—"}</td>
                {currentUserRole === "system_admin" && (
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs font-medium text-zinc-400">
                      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Encrypted
                    </span>
                  </td>
                )}
                <td className="sticky right-0 bg-[#131318] px-4 py-3 text-right shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.3)]">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => openEditModal(user)} title="Edit user" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-zinc-500 transition-all hover:bg-white/[0.06] hover:text-white active:scale-95">
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button onClick={() => handleDelete(user.rowIndex, user.email)} title="Delete user" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-zinc-500 transition-all hover:bg-rose-500/15 hover:text-rose-300 active:scale-95">
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={currentUserRole === "system_admin" ? 7 : 6}>
                  <EmptyState icon={Users} title="No users found in the SystemUsers sheet." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-4">
          <div className="glass-panel noise-overlay mesh-ghost relative max-h-[92dvh] w-full max-w-md animate-pop overflow-y-auto p-6">
            <button onClick={() => setIsModalOpen(false)} className="absolute right-4 top-4 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white">
              <X className="h-5 w-5" />
            </button>
            <h2 className="mb-6 text-xl font-bold tracking-tight text-zinc-50">
              {modalMode === "add" ? "Add New User" : "Edit User"}
            </h2>

            {errorMsg && (
              <div className="mb-4 rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
                  placeholder="user@iti.local"
                />
                {exempt && (
                  <span className="mt-1 block text-xs text-zinc-500">Test account — profile fields optional.</span>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
                  Display Name {!exempt && <span className="text-rose-400">*</span>}
                </label>
                <input
                  type="text"
                  required={!exempt}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
                  placeholder="e.g. Ahmed Eladham"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
                  Phone {!exempt && <span className="text-rose-400">*</span>}
                </label>
                <input
                  type="text"
                  inputMode="tel"
                  required={!exempt}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
                  placeholder="01xxxxxxxxx"
                />
                {phone.trim() !== "" && !phoneCheck.valid && (
                  <span className="mt-1 block text-xs text-amber-400">{phoneCheck.error}</span>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
                  National ID {!exempt && <span className="text-rose-400">*</span>}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required={!exempt}
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
                  placeholder="14 digits"
                />
                {nationalId.trim() !== "" && !idCheck.valid && (
                  <span className="mt-1 block text-xs text-amber-400">{idCheck.error}</span>
                )}
                {idCheck.valid && idCheck.info && (
                  <span className="mt-1 block text-xs text-emerald-400">
                    {idCheck.info.governorate} · {idCheck.info.gender} · born {formatBirthdate(idCheck.info.birthdate)}
                  </span>
                )}
              </div>

              {modalMode === "edit" && activeUser && (
                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
                    Profile Photo
                  </label>
                  <div className="flex items-center gap-3">
                    <UserAvatar src={avatarUrl} name={profileName || activeUser.email} email={activeUser.email} size="md" />
                    <div className="flex flex-col gap-1.5">
                      <label className="btn-ghost-dark h-8 cursor-pointer px-3 text-xs">
                        {isUploadingAvatar ? "Uploading..." : "Upload"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={isUploadingAvatar}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            setIsUploadingAvatar(true);
                            setAvatarMsg(null);
                            try {
                              const form = new FormData();
                              form.append("email", activeUser.email);
                              form.append("photo", file);
                              const res = await fetch("/api/avatar", { method: "POST", body: form });
                              const data = await res.json();
                              if (data.success) {
                                setAvatarUrl(data.url);
                              } else {
                                setAvatarMsg(data.error || "Failed to upload photo.");
                              }
                            } catch {
                              setAvatarMsg("Failed to upload photo.");
                            }
                            setIsUploadingAvatar(false);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={isUploadingAvatar || !avatarUrl}
                        title={avatarUrl ? "Delete the photo permanently" : "No photo uploaded yet"}
                        onClick={async () => {
                          setIsUploadingAvatar(true);
                          setAvatarMsg(null);
                          try {
                            const form = new FormData();
                            form.append("email", activeUser.email);
                            form.append("action", "remove");
                            const res = await fetch("/api/avatar", { method: "POST", body: form });
                            const data = await res.json();
                            if (data.success) {
                              setAvatarUrl(null);
                            } else {
                              setAvatarMsg(data.error || "Failed to remove photo.");
                            }
                          } catch {
                            setAvatarMsg("Failed to remove photo.");
                          }
                          setIsUploadingAvatar(false);
                        }}
                        className="text-xs font-medium text-zinc-500 transition-colors hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-zinc-500"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  {avatarMsg && (
                    <span className="mt-1 block text-xs text-amber-400">{avatarMsg}</span>
                  )}
                  <span className="mt-1 block text-[11px] text-zinc-600">JPEG, PNG, or WebP · max 2MB</span>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">
                  Set / Reset Password {modalMode === "edit" && <span className="text-xs text-zinc-600">(Leave blank to keep current)</span>}
                </label>
                {currentUserRole === "system_admin" ? (
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
                    placeholder={modalMode === "add" ? "Enter a strong password" : "••••••••"}
                  />
                ) : (
                  <input
                    type="password"
                    disabled
                    value="********"
                    className="field-dark cursor-not-allowed py-2.5 opacity-60"
                  />
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-zinc-300">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="field-dark focus:field-dark-focus py-2.5"
                >
                  <option value="coordinator">Coordinator</option>
                  <option value="instructor">Instructor</option>
                  <option value="admin">Admin</option>
                  {currentUserRole === "system_admin" && (
                    <option value="system_admin">System Admin</option>
                  )}
                </select>
              </div>

              {availableRounds.length > 0 && (
                <div>
                  <label className="mb-2 block text-[13px] font-medium text-zinc-300">Assigned Rounds</label>
                  <div className="max-h-40 space-y-2 overflow-y-auto rounded-[0.625rem] border border-white/10 bg-black/50 p-3">
                    {availableRounds.map(round => (
                      <label key={round} className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300 transition-colors hover:text-white">
                        <input
                          type="checkbox"
                          checked={assignedRounds.includes(round)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAssignedRounds(prev => [...prev, round]);
                            } else {
                              setAssignedRounds(prev => prev.filter(r => r !== round));
                            }
                          }}
                          className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent checked:shadow-[0_0_10px_-2px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)]"
                        />
                        {round}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="btn-ghost-dark h-10 px-4"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !profileValid}
                  className="btn-blood h-10 px-4"
                >
                  {loading ? "Saving..." : "Save User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
