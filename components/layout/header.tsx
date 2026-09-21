"use client";

import { signOut } from "next-auth/react";
import Image from "next/image";
import { LogOut } from "lucide-react";

export function Header({
  title,
  name,
  role,
}: {
  title: string;
  name?: string | null;
  role: string;
}) {
  return (
    <header className="flex h-16 items-center justify-between border-b border-slate-800 bg-slate-900 px-6">
      <div className="flex items-center gap-3">
        <Image src="/ITI.png" alt="ITI Logo" width={32} height={32} style={{ width: 'auto', height: 'auto' }} className="object-contain" />
        <div>
          <h1 className="text-lg font-semibold text-slate-100">{title}</h1>
          <p className="text-xs text-slate-400 capitalize">{role} workspace</p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="hidden md:flex items-center gap-2 mr-4 px-3 py-1.5 rounded-full bg-slate-800/50 border border-slate-700/50">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
          </span>
          <span className="text-xs font-medium text-slate-300">Connected to Google Sheets</span>
        </div>
        <div className="text-right">
          <p className="text-sm font-medium text-slate-200">{name}</p>
          <p className="text-xs text-slate-400">{role}</p>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </header>
  );
}
