"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal } from "lucide-react";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import { Dialog } from "@/components/ui/dialog";
import Link from "next/link";
import { addUserAction, reorderUsersAction, updateUserAction, deleteUserAction } from "./actions";
import type { SafeSystemUser } from "@/lib/userProfile";
import { avatarUrlFor, displayNameOf, isTestAccount } from "@/lib/userProfile";
import { formatBirthdate, validateEgyptianMobile, validateEgyptianNationalId } from "@/lib/validators";
import { ambassadorEmailFor } from "@/lib/ambassadorEmails";
import { UserAvatar } from "@/components/ui/user-avatar";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronsUpDown, GripVertical, Trash, Edit2, UserPlus, Users } from "lucide-react";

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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<SafeSystemUser[]>(initialUsers);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const hideTestAccounts = searchParams.get("hideTest") === "1";
  const setHideTestAccounts = (next: boolean) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set("hideTest", "1"); else params.delete("hideTest");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const columns = useMemo<ColumnDef[]>(() => {
    const cols: ColumnDef[] = [
      { key: "name", defaultWidth: 210, minWidth: 130 },
      { key: "role", defaultWidth: 125, minWidth: 95 },
      { key: "phone", defaultWidth: 145, minWidth: 100 },
      { key: "email", defaultWidth: 230, minWidth: 130 },
      { key: "nationalId", defaultWidth: 165, minWidth: 110 },
    ];
    if (currentUserRole === "system_admin") {
      cols.push({ key: "passwordStatus", defaultWidth: 145, minWidth: 110 });
    }
    cols.push({ key: "actions", defaultWidth: 115, minWidth: 90 });
    return cols;
  }, [currentUserRole]);

  const {
    widths,
    totalWidth,
    hasCustomWidths,
    activeKey,
    startResize,
    stepResize,
    resetColumn,
    resetAll,
    tableResizeProps,
  } = useResizableColumns("admin-users", columns);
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
  const [submitAttempted, setSubmitAttempted] = useState(false);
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
    setSubmitAttempted(false);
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
    setSubmitAttempted(false);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || isUploadingAvatar) return;
    if (modalMode === "edit" && !activeUser) return;
    setErrorMsg(null);

    // Never fail silently: the Save button stays clickable, and an invalid
    // profile reports the exact missing/invalid field instead of doing nothing.
    if (!profileValid) {
      setSubmitAttempted(true);
      setErrorMsg(
        profileName.trim() === ""
          ? "Display name is required."
          : !phoneCheck.valid
            ? phoneCheck.error || "Phone must be a valid Egyptian mobile number (01xxxxxxxxx)."
            : idCheck.error || "National ID must be a valid 14-digit Egyptian ID.",
      );
      return;
    }

    setLoading(true);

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
        const res = await updateUserAction(activeUser!.rowIndex, activeUser!.email, email, password || null, role, assignedRounds, {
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

  const [deletingEmail, setDeletingEmail] = useState<string | null>(null);
  const handleDelete = async (rowIndex: number, userEmail: string) => {
    if (deletingEmail) return;
    if (!confirm(`Are you sure you want to delete ${userEmail}?`)) return;
    setDeletingEmail(userEmail);
    try {
      const res = await deleteUserAction(rowIndex, userEmail);
      if (!res.success) {
        alert(res.error);
      } else {
        window.location.reload();
      }
    } catch {
      alert("Failed to delete user");
    } finally {
      setDeletingEmail(null);
    }
  };

  const toggleSort = (key: SortKey) => {
    setSort((prev) => {
      if (prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return { key: null, dir: "asc" };
    });
  };

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (hideTestAccounts && isTestAccount(u.email)) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      const hay = [displayNameOf(u), u.email, u.phone, u.nationalId, u.role, (u.assignedRounds || []).join(" ")].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [users, query, roleFilter, hideTestAccounts]);

  const displayedUsers = useMemo(() => {
    if (!sort.key) return filteredUsers;
    const sorted = [...filteredUsers];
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
  }, [filteredUsers, sort]);

  const filtersActive = query.trim() !== "" || roleFilter !== "all" || hideTestAccounts || sort.key !== null;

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



  const buildReportSpec = (): EntityReportSpec => ({
    filename: "system-users-report",
    category: "Admin / Users",
    title: "System Users Report",
    subtitle: filtersActive ? "Filtered users view" : "All users",
    generatedBy: "System Admin",
    metadata: [
      { label: "Scope", value: filtersActive ? "Filtered" : "All users" },
      { label: "Search", value: query.trim() || "—" },
      { label: "Role filter", value: roleFilter === "all" ? "All roles" : roleFilter },
      { label: "Hide test accounts", value: hideTestAccounts ? "Yes" : "No" },
    ],
    kpis: [
      { label: "Shown users", value: String(displayedUsers.length) },
      { label: "Total users", value: String(users.length) },
      { label: "Admins", value: String(users.filter((u) => u.role === "admin" || u.role === "system_admin").length) },
      { label: "Instructors", value: String(users.filter((u) => u.role === "instructor").length) },
      { label: "Coordinators", value: String(users.filter((u) => u.role === "coordinator").length) },
    ],
    tables: [
      {
        title: "Users",
        headers: ["Name", "Email", "Role", "Phone", "National ID", "Assigned Rounds", "Test Account"],
        rows: displayedUsers.map((u) => [
          displayNameOf(u),
          u.email,
          u.role,
          u.phone || "—",
          u.nationalId || "—",
          (u.assignedRounds || []).join(", ") || "—",
          isTestAccount(u.email) ? "Yes" : "No",
        ]),
      },
    ],
  });

  return (
    <div className="space-y-6">
      <div className="glass-panel p-4 space-y-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_220px_auto]">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"><Search className="h-3.5 w-3.5" /> Search users</span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, phone, ID, round..." className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600" />
            </label>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"><SlidersHorizontal className="h-3.5 w-3.5" /> Role</span>
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="field-dark focus:field-dark-focus py-2.5">
                <option value="all">All roles</option>
                <option value="system_admin">System Admin</option>
                <option value="admin">Admin</option>
                <option value="instructor">Instructor</option>
                <option value="coordinator">Coordinator</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-2)] px-3 py-2.5 text-sm text-[var(--text)]">
              <input type="checkbox" checked={hideTestAccounts} onChange={(e) => setHideTestAccounts(e.target.checked)} className="h-4 w-4 accent-[var(--theme-accent)]" />
              Hide test accounts
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EntityReportMenu label="Users Report" buildSpec={buildReportSpec} />
            <ResetColumnWidthsButton show={hasCustomWidths} onReset={resetAll} />
            <button onClick={openAddModal} className="btn-blood h-10 px-4">
              <UserPlus className="h-4 w-4" />
              Add User
            </button>
          </div>
        </div>
        <p className="text-[11px] text-[var(--muted)]">Showing <span className="font-semibold text-[var(--text)]">{displayedUsers.length}</span> of {users.length} users{hideTestAccounts ? " (test accounts hidden)" : ""}{filtersActive ? " · drag reorder disabled while filtered/sorted" : ""}.</p>
      </div>

      <div className="glass-panel animate-rise overflow-hidden">
        <div className="overflow-x-auto">
        <table
          {...tableResizeProps}
          data-resizable-managed="true"
          className="table-shell table-fixed whitespace-nowrap text-left"
          style={{ width: totalWidth, minWidth: "100%" }}
        >
          <colgroup>
            {columns.map((col) => (
              <col key={col.key} style={{ width: widths[col.key] }} />
            ))}
          </colgroup>
          <thead className="border-b border-[var(--border-subtle)] bg-[var(--panel-2)] text-xs uppercase text-zinc-500">
              <tr>
                <th className="sticky left-0 z-20 border-r border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    title="Sort by name (click again to reverse, third click clears)"
                    className="flex min-h-[44px] w-full min-w-0 items-center gap-1.5 uppercase transition-colors hover:text-zinc-200"
                  >
                    <span className="truncate">Name</span> <SortHeaderIcon active={sort.key === "name"} dir={sort.dir} />
                  </button>
                  <ColumnResizeHandle colKey="name" label="Name" active={activeKey === "name"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th
                  style={{ left: widths.name }}
                  className="md:sticky z-20 border-r border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3 font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("role")}
                    title="Sort by role (click again to reverse, third click clears)"
                    className="flex min-h-[44px] w-full min-w-0 items-center gap-1.5 uppercase transition-colors hover:text-zinc-200"
                  >
                    <span className="truncate">Role</span> <SortHeaderIcon active={sort.key === "role"} dir={sort.dir} />
                  </button>
                  <ColumnResizeHandle colKey="role" label="Role" active={activeKey === "role"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">Phone</span>
                  <ColumnResizeHandle colKey="phone" label="Phone" active={activeKey === "phone"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">Email</span>
                  <ColumnResizeHandle colKey="email" label="Email" active={activeKey === "email"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">National ID</span>
                  <ColumnResizeHandle colKey="nationalId" label="National ID" active={activeKey === "nationalId"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                {currentUserRole === "system_admin" && (
                  <th className="relative bg-[var(--panel-2)] px-4 py-3 font-semibold">
                    <span className="block truncate">Password Status</span>
                    <ColumnResizeHandle colKey="passwordStatus" label="Password Status" active={activeKey === "passwordStatus"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                )}
                <th className="md:sticky right-0 z-20 bg-[var(--panel-2)] px-4 py-3 text-right font-semibold shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.2)]">
                  <span className="block truncate">Actions</span>
                  <ColumnResizeHandle colKey="actions" label="Actions" active={activeKey === "actions"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
              </tr>
          </thead>
          <tbody>
            {displayedUsers.map(user => (
              <tr
                key={user.email}
                draggable={!filtersActive}
                onDragStart={(e) => {
                  if (filtersActive) return;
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
                  if (!filtersActive) handleDrop(user.email);
                }}
                onDragEnd={() => {
                  setDragEmail(null);
                  setOverEmail(null);
                }}
                className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03] ${
                  dragEmail === user.email ? "opacity-40" : ""
                     } ${overEmail === user.email && dragEmail !== user.email ? "bg-itiAccent/10" : ""}`}
              >
                <td className="sticky left-0 z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100">
                  <span className="flex items-center gap-2.5">
                    <span title={filtersActive ? "Clear filters/sort to reorder" : "Drag to reorder"} className={`hidden shrink-0 sm:block ${filtersActive ? "cursor-not-allowed text-zinc-700" : "cursor-grab text-zinc-600 transition-colors hover:text-zinc-300 active:cursor-grabbing"}`}>
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <UserAvatar src={avatarUrlFor(user.avatar)} name={displayNameOf(user)} email={user.email} size="xs" />
                    <span className="min-w-0">
                      <Link
                        href={`/admin/users/${encodeURIComponent(user.email)}`}
                        title={`Open full profile for ${displayNameOf(user)}`}
                        className="group inline-flex max-w-full items-center gap-1 text-[var(--text)] transition-colors hover:text-[var(--theme-accent)]"
                      >
                        <span className="truncate underline-offset-4 group-hover:underline">
                          {displayNameOf(user)}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                      </Link>
                      {isTestAccount(user.email) && (
                        <span className="mt-0.5 block w-fit rounded border border-white/10 bg-white/[0.05] px-1.5 py-px text-[10px] font-medium text-zinc-500">test</span>
                      )}
                    </span>
                  </span>
                </td>
                <td
                  style={{ left: widths.name }}
                  className="md:sticky z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3"
                >
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    user.role === 'system_admin' ? 'border-rose-500/40 bg-rose-500/15 font-bold text-rose-300 shadow-[0_0_12px_-4px_rgb(225_29_72/0.8)]' :
                    user.role === 'admin' ? 'border-violet-500/30 bg-violet-500/10 text-violet-300' :
                    user.role === 'instructor' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' :
                    'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  }`}>
                    {user.role}
                  </span>
                </td>
                <td className="overflow-hidden truncate px-4 py-3 font-mono text-[13px] text-zinc-400" title={user.phone || undefined}>{user.phone || "—"}</td>
                <td className="overflow-hidden truncate px-4 py-3 text-[13px] text-zinc-400" title={user.email}>{user.email}</td>
                <td className="overflow-hidden truncate px-4 py-3 font-mono text-[13px] text-zinc-400" title={user.nationalId || undefined}>{user.nationalId || "—"}</td>
                {currentUserRole === "system_admin" && (
                  <td className="overflow-hidden px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs font-medium text-zinc-400">
                      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Encrypted
                    </span>
                  </td>
                )}
                <td className="md:sticky right-0 z-10 overflow-hidden bg-[var(--panel-solid)] px-4 py-3 text-right shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.3)]">
                  <div className="flex items-center justify-end gap-1">
                    <button type="button" onClick={() => openEditModal(user)} title="Edit user" aria-label={`Edit user ${user.email}`} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-zinc-500 transition-all hover:bg-white/[0.06] hover:text-white active:scale-95">
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => handleDelete(user.rowIndex, user.email)} disabled={deletingEmail !== null} title="Delete user" aria-label={`Delete user ${user.email}`} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-zinc-500 transition-all hover:bg-rose-500/15 hover:text-rose-300 active:scale-95 disabled:opacity-50">
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {displayedUsers.length === 0 && (
              <tr>
                <td colSpan={currentUserRole === "system_admin" ? 7 : 6}>
                  <EmptyState icon={Users} title={users.length === 0 ? "No users found in the SystemUsers sheet." : "No users match the current filters."} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <Dialog
        open={isModalOpen}
        busy={loading || isUploadingAvatar}
        onClose={() => {
          if (!loading && !isUploadingAvatar) setIsModalOpen(false);
        }}
        title={modalMode === "add" ? "Add New User" : "Edit User"}
        ariaLabel={modalMode === "add" ? "Add New User" : "Edit User"}
        className="glass-panel noise-overlay mesh-ghost max-w-md p-6"
      >
            <form onSubmit={handleSubmit} className="space-y-4">
              <fieldset disabled={loading} className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="block text-[13px] font-medium text-zinc-300">Email</label>
                  {profileName.trim() && modalMode === "add" && (
                    <button
                      type="button"
                      onClick={() => setEmail(ambassadorEmailFor(profileName))}
                      className="text-[11px] font-medium text-itiAccent hover:underline"
                    >
                      Generate from name
                    </button>
                  )}
                </div>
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
                {!exempt && submitAttempted && profileName.trim() === "" && (
                  <span className="mt-1 block text-xs text-amber-400">Display name is required.</span>
                )}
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
                {!exempt && submitAttempted && phone.trim() === "" && (
                  <span className="mt-1 block text-xs text-amber-400">Phone is required (01xxxxxxxxx).</span>
                )}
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
                {!exempt && submitAttempted && nationalId.trim() === "" && (
                  <span className="mt-1 block text-xs text-amber-400">National ID is required (14 digits).</span>
                )}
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
                                setUsers((prev) => prev.map((u) => u.email === activeUser.email ? { ...u, avatar: data.token || u.avatar } : u));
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
                              setUsers((prev) => prev.map((u) => u.email === activeUser.email ? { ...u, avatar: "" } : u));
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

              </fieldset>
              {errorMsg && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop"
                >
                  {errorMsg}
                </div>
              )}
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={loading || isUploadingAvatar}
                  className="btn-ghost-dark h-10 px-4"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || isUploadingAvatar}
                  className="btn-blood h-10 px-4"
                >
                  {loading ? "Saving..." : "Save User"}
                </button>
              </div>
            </form>
      </Dialog>
    </div>
  );
}
