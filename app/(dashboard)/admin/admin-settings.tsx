"use client";

import { useState } from "react";
import { updateCourseSettings } from "./actions";

export function AdminSettings() {
  const [tasksCount, setTasksCount] = useState<number>(3);
  const [attendanceDays, setAttendanceDays] = useState<number>(5);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    
    // Call server action to push changes
    const result = await updateCourseSettings(tasksCount, attendanceDays);
    if (result.success) {
      setMessage({ text: "Settings saved successfully! Classrooms will dynamically reflect these columns.", type: "success" });
    } else {
      setMessage({ text: result.error || "Failed to save settings.", type: "error" });
    }
    
    setIsSaving(false);
  };

  return (
    <div className="space-y-8 mt-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Course Structure Configuration</h2>
        <form onSubmit={handleSave} className="space-y-4 max-w-sm">
          {message && (
            <div className={`p-3 rounded-md text-sm ${message.type === "success" ? "bg-green-900/50 border border-green-900 text-green-200" : "bg-red-900/50 border border-red-900 text-red-200"}`}>
              {message.text}
            </div>
          )}
          
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Total Number of Tasks</label>
            <input 
              type="number" 
              min="1" 
              max="20"
              value={tasksCount}
              onChange={(e) => setTasksCount(Number(e.target.value))}
              className="w-full border border-slate-700 bg-slate-950 text-slate-100 rounded-md p-2 focus:ring-accent focus:border-accent"
            />
            <p className="text-xs text-slate-500 mt-1">This dynamically adds/removes task columns for coordinators.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Total Attendance Days</label>
            <input 
              type="number" 
              min="1" 
              max="30"
              value={attendanceDays}
              onChange={(e) => setAttendanceDays(Number(e.target.value))}
              className="w-full border border-slate-700 bg-slate-950 text-slate-100 rounded-md p-2 focus:ring-accent focus:border-accent"
            />
            <p className="text-xs text-slate-500 mt-1">This dynamically manages attendance day columns.</p>
          </div>

          <button 
            type="submit" 
            disabled={isSaving}
            className="w-full bg-accent text-white rounded-md py-2 font-medium hover:bg-red-800 transition-colors disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Apply Settings"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Historical Data & Past Rounds</h2>
        <p className="text-sm text-slate-400 mb-4">Select a past round to read read-only data from archived Google Sheets.</p>
        
        <div className="flex gap-4 items-center">
          <select className="border border-slate-700 bg-slate-950 text-slate-100 rounded-md p-2 text-sm max-w-xs w-full focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent">
            <option>FS-Web Round 45 (Current)</option>
            <option>FS-Web Round 44 (Archived)</option>
            <option>Python Round 12 (Archived)</option>
          </select>
          <button className="bg-slate-800 border border-slate-700 text-slate-200 px-4 py-2 rounded-md hover:bg-slate-700 transition-colors text-sm font-medium">
            View Data
          </button>
        </div>
      </section>
    </div>
  );
}
