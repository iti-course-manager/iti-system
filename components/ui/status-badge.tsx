import type { StudentStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: StudentStatus }) {
  const styles =
    status === "Disqualified"
      ? "bg-red-50 text-red-700 ring-red-200"
      : "bg-emerald-50 text-emerald-700 ring-emerald-200";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${styles}`}>
      {status}
    </span>
  );
}
