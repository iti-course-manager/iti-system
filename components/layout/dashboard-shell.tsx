import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { PageTransition } from "@/components/layout/page-transition";
import type { UserRole } from "@/lib/types";

export function DashboardShell({
  role,
  name,
  title,
  children,
}: {
  role: UserRole;
  name?: string | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen bg-void text-mist-100">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0" aria-hidden>
        <div className="absolute -top-40 left-1/4 h-96 w-[42rem] rounded-full bg-[#e30613]/[0.07] blur-[120px]" />
        <div className="absolute bottom-0 right-0 h-80 w-80 rounded-full bg-[#8f040d]/[0.08] blur-[100px]" />
        <div
          className="absolute left-[-8rem] top-1/3 h-[26rem] w-[26rem] rounded-full bg-violet-700/[0.08] blur-[130px]"
          style={{ opacity: "var(--ambient-violet)" }}
        />
        <div
          className="absolute bottom-[-6rem] left-1/2 h-72 w-[36rem] -translate-x-1/2 rounded-full bg-violet-950/[0.12] blur-[110px]"
          style={{ opacity: "var(--ambient-violet)" }}
        />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(rgb(255 255 255 / 0.025) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.025) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse 90% 60% at 50% 0%, black 30%, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 90% 60% at 50% 0%, black 30%, transparent 75%)",
          }}
        />
      </div>

      <Sidebar role={role} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <Header title={title} name={name} role={role} />
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}
