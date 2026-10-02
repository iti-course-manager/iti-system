export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  const shimmer =
    "bg-[linear-gradient(100deg,#16161c_30%,#232329_50%,#16161c_70%)] bg-[length:200%_100%] animate-shimmer";
  return (
    <div className="glass-panel space-y-4 p-5">
      <div className={`h-8 w-64 rounded-lg ${shimmer}`} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className={`h-6 w-40 rounded-md ${shimmer}`} />
          <div className={`h-6 flex-1 rounded-md ${shimmer}`} />
          <div className={`hidden h-6 w-28 rounded-md sm:block ${shimmer}`} />
          <div className={`hidden h-6 w-28 rounded-md md:block ${shimmer}`} />
        </div>
      ))}
    </div>
  );
}
