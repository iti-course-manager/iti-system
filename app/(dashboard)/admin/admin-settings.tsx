export function AdminSettings() {
  return (
    <div className="space-y-8 mt-8">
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
