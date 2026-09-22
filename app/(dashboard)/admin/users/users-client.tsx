"use client";

import { useState } from "react";
import { addUserAction, updateUserAction, deleteUserAction } from "./actions";
import type { SystemUser } from "@/lib/users";
import { Trash, Edit2, UserPlus, X } from "lucide-react";

export function UsersClient({ initialUsers, availableRounds, currentUserRole }: { initialUsers: SystemUser[], availableRounds: string[], currentUserRole: string }) {
  const [users, setUsers] = useState<SystemUser[]>(initialUsers);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [activeUser, setActiveUser] = useState<SystemUser | null>(null);
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("coordinator");
  const [assignedRounds, setAssignedRounds] = useState<string[]>([]);
  
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openAddModal = () => {
    setModalMode("add");
    setActiveUser(null);
    setEmail("");
    setPassword("");
    setRole("coordinator");
    setAssignedRounds([]);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (user: SystemUser) => {
    setModalMode("edit");
    setActiveUser(user);
    setEmail(user.email);
    setPassword(""); // Keep blank unless they want to change it
    setRole(user.role);
    setAssignedRounds(user.assignedRounds || []);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const roundsStr = assignedRounds.join(", ");
      
      if (modalMode === "add") {
        if (!password && currentUserRole === "system_admin") {
          throw new Error("Password is required for new users");
        }
        const res = await addUserAction(email, password || "default123", role, roundsStr); // Provide default if not sys admin
        if (!res.success) throw new Error(res.error);
        
        window.location.reload();
      } else {
        if (!activeUser) return;
        const res = await updateUserAction(activeUser.rowIndex, activeUser.email, email, password || null, role, roundsStr);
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
    } catch (error: unknown) {
      alert("Failed to delete user");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 bg-accent text-white px-4 py-2 rounded-md font-medium hover:bg-red-800 transition-colors"
        >
          <UserPlus className="h-4 w-4" />
          Add User
        </button>
      </div>

      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm text-slate-300">
          <thead className="bg-slate-950 border-b border-slate-800 text-xs text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              {currentUserRole === "system_admin" && (
                <th className="px-4 py-3 font-medium">Password Status</th>
              )}
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map(user => (
              <tr key={user.email} className="hover:bg-slate-800/50 transition-colors">
                <td className="px-4 py-3 font-medium text-slate-200">{user.email}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${
                    user.role === 'system_admin' ? 'bg-red-900 text-red-200 border border-red-700 font-bold' :
                    user.role === 'admin' ? 'bg-purple-900/50 text-purple-200 border border-purple-800' : 
                    user.role === 'instructor' ? 'bg-emerald-900 text-emerald-200 border border-emerald-700' :
                    'bg-blue-900/50 text-blue-200 border border-blue-800'
                  }`}>
                    {user.role}
                  </span>
                </td>
                {currentUserRole === "system_admin" && (
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700">
                      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Encrypted
                    </span>
                  </td>
                )}
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-3">
                    <button onClick={() => openEditModal(user)} className="text-slate-400 hover:text-white transition-colors">
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button onClick={() => handleDelete(user.rowIndex, user.email)} className="text-slate-400 hover:text-red-400 transition-colors">
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                  No users found in SystemUsers sheet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 relative">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white">
              <X className="h-5 w-5" />
            </button>
            <h2 className="text-xl font-semibold text-white mb-6">
              {modalMode === "add" ? "Add New User" : "Edit User"}
            </h2>

            {errorMsg && (
              <div className="mb-4 p-3 bg-red-900/50 border border-red-800 text-red-200 rounded-md text-sm">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-md py-2 px-3 focus:ring-2 focus:ring-accent focus:outline-none"
                  placeholder="user@iti.local"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">
                  Set / Reset Password {modalMode === "edit" && <span className="text-xs text-slate-500">(Leave blank to keep current)</span>}
                </label>
                {currentUserRole === "system_admin" ? (
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-md py-2 px-3 focus:ring-2 focus:ring-accent focus:outline-none"
                    placeholder={modalMode === "add" ? "Enter a strong password" : "••••••••"}
                  />
                ) : (
                  <input
                    type="password"
                    disabled
                    value="********"
                    className="w-full bg-slate-900 border border-slate-700 text-slate-500 rounded-md py-2 px-3 cursor-not-allowed opacity-70"
                  />
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-md py-2 px-3 focus:ring-2 focus:ring-accent focus:outline-none"
                >
                  <option value="coordinator">Coordinator</option>
                  <option value="instructor">Instructor</option>
                  <option value="admin">Admin</option>
                  {currentUserRole === "system_admin" && (
                    <option value="system_admin">System Admin</option>
                  )}
                </select>
              </div>

              {(role === "instructor" || role === "coordinator") && availableRounds.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">Assigned Rounds</label>
                  <div className="space-y-2 max-h-40 overflow-y-auto bg-slate-950 border border-slate-700 rounded-md p-3">
                    {availableRounds.map(round => (
                      <label key={round} className="flex items-center gap-2 text-sm text-slate-300">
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
                          className="rounded border-slate-600 bg-slate-800 text-accent focus:ring-accent"
                        />
                        {round}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-md text-slate-300 hover:bg-slate-800 font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-md bg-accent text-white font-medium hover:bg-red-800 transition-colors disabled:opacity-50"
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
