import { redirect } from "next/navigation";
import { AuthSessionProvider } from "@/components/auth/session-provider";
import { DashboardTitleProvider } from "@/components/layout/dashboard-title-context";
import { Header } from "@/components/layout/header";
import { Sidebar } from "@/components/layout/sidebar";
import { getCachedSession } from "@/lib/session";

export default async function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCachedSession();
  if (!session?.user || !session.user.role) {
    redirect("/login");
  }
  return (
    <AuthSessionProvider>
      <DashboardTitleProvider>
        <div className="relative flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
          {/* Ambient High-Tech Command Center backdrop */}
          <div className="print:hidden pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
            <div className="bg-ambient-grid absolute inset-0 opacity-65" />
            <div className="absolute -top-24 left-1/4 h-[40rem] w-[36rem] rounded-full bg-[var(--theme-accent)]/[0.06] blur-[140px]" />
            <div className="absolute top-1/3 right-1/4 h-[32rem] w-[32rem] rounded-full bg-[var(--telemetry)]/[0.045] blur-[140px]" />
            <div className="absolute -bottom-32 right-0 h-[48rem] w-[48rem] rounded-full bg-[var(--theme-accent)]/[0.045] blur-[150px]" />
          </div>

          <Sidebar role={session.user.role} name={session.user.name} />
          <div className="relative flex min-w-0 flex-1 flex-col">
            <Header name={session.user.name} role={session.user.role} />
            {children}
          </div>
        </div>
      </DashboardTitleProvider>
    </AuthSessionProvider>
  );
}
