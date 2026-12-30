export default function DashboardLoading() {
  return (
    <main className="flex-1 space-y-5 p-4 sm:p-6 lg:p-8" aria-busy="true" aria-label="Loading page">
      <div className="glass-panel space-y-3 p-5 sm:p-6">
        <div className="h-3 w-36 rounded bg-[var(--panel-solid)] animate-pulse" />
        <div className="h-7 w-64 max-w-full rounded-lg bg-[var(--panel-solid)] animate-pulse" />
        <div className="h-4 w-96 max-w-full rounded bg-[var(--panel-solid)] animate-pulse" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="glass-panel space-y-3 p-5">
            <div className="h-3 w-24 rounded bg-[var(--panel-solid)] animate-pulse" />
            <div className="h-8 w-20 rounded-lg bg-[var(--panel-solid)] animate-pulse" />
            <div className="h-3 w-32 rounded bg-[var(--panel-solid)] animate-pulse" />
          </div>
        ))}
      </div>

      <div className="glass-panel space-y-3 p-5">
        <div className="h-8 w-64 max-w-full rounded-lg bg-[var(--panel-solid)] animate-pulse" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-6 w-36 rounded-md bg-[var(--panel-solid)] animate-pulse" />
            <div className="h-6 flex-1 rounded-md bg-[var(--panel-solid)] animate-pulse" />
            <div className="hidden h-6 w-28 rounded-md bg-[var(--panel-solid)] animate-pulse sm:block" />
            <div className="hidden h-6 w-24 rounded-md bg-[var(--panel-solid)] animate-pulse md:block" />
          </div>
        ))}
      </div>
    </main>
  );
}
