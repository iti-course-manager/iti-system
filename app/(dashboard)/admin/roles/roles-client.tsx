"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Save, Trash2 } from "lucide-react";
import { PERMISSION_CATALOG, type PermissionKey, type RoleDefinition } from "@/lib/permissions";
import {
  assignCustomRoleAction,
  createRoleAction,
  deleteRoleAction,
  updateRoleAction,
} from "./actions";

type UserOption = { email: string; role: string; customRoleCode?: string | null };

function PermissionCheckboxes({
  selected,
  onChange,
  disabled,
}: {
  selected: PermissionKey[];
  onChange: (next: PermissionKey[]) => void;
  disabled?: boolean;
}) {
  const toggle = (key: PermissionKey, checked: boolean) => {
    onChange(checked ? [...selected, key] : selected.filter((k) => k !== key));
  };
  const groups = Array.from(new Set(PERMISSION_CATALOG.map((p) => p.group)));
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {groups.map((group) => (
        <fieldset key={group} className="rounded-xl border border-white/[0.06] p-3">
          <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">{group}</legend>
          <div className="space-y-1.5">
            {PERMISSION_CATALOG.filter((p) => p.group === group).map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-[13px] text-zinc-300">
                <input
                  type="checkbox"
                  checked={selected.includes(p.key)}
                  disabled={disabled}
                  onChange={(e) => toggle(p.key, e.target.checked)}
                />
                <span>{p.label}</span>
                <span className="font-mono text-[10px] text-zinc-500">{p.key}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function RolesClient({
  initialRoles,
  users,
}: {
  initialRoles: RoleDefinition[];
  users: UserOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Create form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [createPerms, setCreatePerms] = useState<PermissionKey[]>(["view_dashboard", "view_applicants"]);

  // Per-role edit drafts keyed by code
  const [drafts, setDrafts] = useState<Record<string, { name: string; description: string; permissions: PermissionKey[] }>>({});

  // Assignment
  const [assignEmail, setAssignEmail] = useState(users[0]?.email || "");
  const [assignCode, setAssignCode] = useState("");

  const draftFor = (role: RoleDefinition) =>
    drafts[role.code] ?? { name: role.name, description: role.description, permissions: role.permissions };

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, okText: string, onSuccess?: () => void) => {
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.success) {
          setMsg({ text: res.error || "Action failed.", type: "error" });
          return;
        }
        onSuccess?.();
        setMsg({ text: okText, type: "success" });
        router.refresh();
      } catch {
        setMsg({ text: "Action failed.", type: "error" });
      }
    });
  };

  return (
    <div className="space-y-5">
      {msg && (
        <p
          role="alert"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            msg.type === "success"
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/25 bg-rose-500/10 text-rose-200"
          }`}
        >
          {msg.text}
        </p>
      )}

      <section className="glass-panel space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
          <KeyRound className="h-4 w-4 text-[var(--telemetry)]" /> Create custom role
        </h2>
        <p className="text-xs text-[var(--muted)]">
          Custom roles grant <strong>additional</strong> permissions on top of the user&apos;s base role. They never
          remove base access or override system-admin-only areas.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code e.g. reviewer_lead" className="field-dark" aria-label="Role code" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" className="field-dark" aria-label="Role name" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" className="field-dark" aria-label="Role description" />
        </div>
        <PermissionCheckboxes selected={createPerms} onChange={setCreatePerms} />
        <button
          type="button"
          disabled={isPending}
          className="btn-blood h-9 px-4 text-xs"
          onClick={() =>
            run(
              () => createRoleAction({ code, name, description, permissions: createPerms }),
              "Role created.",
              () => {
                setCode("");
                setName("");
                setDescription("");
                setCreatePerms(["view_dashboard", "view_applicants"]);
              },
            )
          }
        >
          <Plus className="h-3.5 w-3.5" /> Create role
        </button>
      </section>

      {initialRoles.map((role) => {
        const draft = draftFor(role);
        const isSystemAdminRole = role.code === "system_admin";
        const isLockedBuiltin = isSystemAdminRole;
        return (
          <section key={role.code} className="glass-panel space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-sm font-bold text-[var(--text)]">{role.code}</h3>
              {role.isSystem && (
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                  {isSystemAdminRole ? "System role (locked)" : "System role (editable by system admin)"}
                </span>
              )}
              <span className="text-xs text-[var(--muted)]">{role.permissions.length} permissions</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={draft.name}
                aria-label={`${role.code} name`}
                disabled={isLockedBuiltin}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [role.code]: { ...draft, name: e.target.value } }))
                }
                className="field-dark"
              />
              <input
                value={draft.description}
                aria-label={`${role.code} description`}
                disabled={isLockedBuiltin}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [role.code]: { ...draft, description: e.target.value } }))
                }
                placeholder="Description"
                className="field-dark"
              />
            </div>
            <PermissionCheckboxes
              selected={draft.permissions}
              disabled={isLockedBuiltin}
              onChange={(next) =>
                setDrafts((prev) => ({ ...prev, [role.code]: { ...draft, permissions: next } }))
              }
            />
            {!isLockedBuiltin && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  className="btn-blood h-9 px-4 text-xs"
                  onClick={() =>
                    run(
                      () =>
                        updateRoleAction({
                          code: role.code,
                          name: draft.name,
                          description: draft.description,
                          permissions: draft.permissions,
                        }),
                      "Role updated.",
                      () =>
                        setDrafts((prev) => {
                          const next = { ...prev };
                          delete next[role.code];
                          return next;
                        }),
                    )
                  }
                >
                  <Save className="h-3.5 w-3.5" /> Save role
                </button>
                {!role.isSystem && (
                  <button
                    type="button"
                    disabled={isPending}
                    className="btn-ghost h-9 px-3 text-xs text-rose-300"
                    onClick={() => {
                      if (!window.confirm(`Delete custom role "${role.code}"? Users assigned to it will lose those extra permissions.`)) return;
                      run(() => deleteRoleAction(role.code), "Role deleted.");
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}

      <section className="glass-panel space-y-3 p-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text)]">Assign custom role to user</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          <select value={assignEmail} onChange={(e) => setAssignEmail(e.target.value)} className="field-dark" aria-label="User">
            {users.map((u) => (
              <option key={u.email} value={u.email}>
                {u.email} ({u.role}
                {u.customRoleCode ? ` · custom:${u.customRoleCode}` : ""})
              </option>
            ))}
          </select>
          <select value={assignCode} onChange={(e) => setAssignCode(e.target.value)} className="field-dark" aria-label="Custom role">
            <option value="">No custom role (base role only)</option>
            {initialRoles
              .filter((r) => !r.isSystem)
              .map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} — {r.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={isPending || !assignEmail}
            className="btn-blood h-9 px-4 text-xs"
            onClick={() =>
              run(
                () => assignCustomRoleAction({ email: assignEmail, customRoleCode: assignCode || null }),
                "Custom role updated for user.",
              )
            }
          >
            Assign
          </button>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Users pick up new permissions on their next session revalidation (within a minute) or next sign-in.
        </p>
      </section>
    </div>
  );
}
