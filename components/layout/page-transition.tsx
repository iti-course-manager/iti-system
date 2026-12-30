"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <main key={pathname} className="flex-1 p-4 sm:p-6 lg:p-8">
      {children}
    </main>
  );
}
