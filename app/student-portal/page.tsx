import { cookies } from "next/headers";
import { verifyStudentSession } from "@/lib/studentAuth";
import { loadStudentPortal, type StudentPortalView } from "@/lib/studentPortalData";
import { STUDENT_COOKIE } from "@/lib/studentPortalConstants";
import { StudentPortalClient } from "./student-portal-client";

export const dynamic = "force-dynamic";

function sessionSecret(): string {
  return process.env.STUDENT_SESSION_SECRET || process.env.NEXTAUTH_SECRET || "";
}

export default async function StudentPortalPage() {
  const store = await cookies();
  const token = store.get(STUDENT_COOKIE)?.value;
  const session = token ? verifyStudentSession(token, sessionSecret()) : null;

  let view: StudentPortalView | null = null;
  let loadError = false;
  if (session) {
    try { view = await loadStudentPortal(session); } catch { loadError = true; }
  }

  return (
    <StudentPortalClient
      session={session ? { name: session.name } : null}
      view={view}
      loadError={loadError}
    />
  );
}
