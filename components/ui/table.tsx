import type { ReactNode } from "react";

/**
 * Responsive table wrapper: horizontal scroll on small screens, no
 * fixed widths. Use around every <table> (plan Phase 3).
 */
export function TableWrapper({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`w-full overflow-x-auto ${className}`} role="region" aria-label="Scrollable table">
      {children}
    </div>
  );
}
