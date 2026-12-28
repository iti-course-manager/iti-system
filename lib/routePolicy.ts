// /api/mobile is bearer-token authenticated inside its route handlers (no
// cookie session), so the cookie proxy must let it through; handlers enforce
// token + permission checks themselves. No student endpoints exist there.
export const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password", "/student-portal", "/verify", "/exam-kiosk", "/api/cron/sync", "/api/mobile"] as const;

export function matchesPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

const RESTRICTED_FOR_COORDINATOR_INSTRUCTOR = [
  "/admin",
  "/db-sync",
  "/students/monitor",
  "/reports",
  "/quizzes",
  "/interviews/exam",
  "/interviews/schedule",
  "/data-manager",
] as const;

export function isRestrictedForCoordinatorOrInstructor(pathname: string): boolean {
  return RESTRICTED_FOR_COORDINATOR_INSTRUCTOR.some((p) => pathname.startsWith(p));
}

export function homeForRole(role: string | undefined): string {
  if (role === "admin" || role === "system_admin") return "/admin";
  if (role === "instructor") return "/instructor";
  return "/coordinator";
}
