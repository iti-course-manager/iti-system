"use client";

import { useRouter, useSearchParams } from "next/navigation";

export function ClassroomFilter({ courses, selectedCourse }: { courses: string[], selectedCourse: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  return (
    <div className="flex items-center gap-3 bg-slate-800/50 p-3 rounded-lg border border-slate-700/50">
      <label htmlFor="course-select" className="text-sm font-medium text-slate-300">
        Active Course:
      </label>
      <select
        id="course-select"
        value={selectedCourse}
        onChange={(e) => {
          const params = new URLSearchParams(searchParams.toString());
          params.set("course", e.target.value);
          router.push(`?${params.toString()}`);
        }}
        className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
      >
        <option value="" disabled>Select a course</option>
        {courses.map(c => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    </div>
  );
}
