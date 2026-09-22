"use client";

import { useRouter, useSearchParams } from "next/navigation";

export function ClassroomFilter({ rounds, selectedRound }: { rounds: string[], selectedRound: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  return (
    <div className="flex items-center gap-3 bg-slate-800/50 p-3 rounded-lg border border-slate-700/50">
      <label htmlFor="round-select" className="text-sm font-medium text-slate-300">
        Active Round:
      </label>
      <select
        id="round-select"
        value={selectedRound}
        disabled={rounds.length <= 1}
        onChange={(e) => {
          const params = new URLSearchParams(searchParams.toString());
          params.set("round", e.target.value);
          router.push(`?${params.toString()}`);
        }}
        className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
      >
        <option value="" disabled>Select a round</option>
        {(rounds || []).map(r => (
          <option key={r} value={r}>{r}</option>
        ))}
      </select>
    </div>
  );
}
