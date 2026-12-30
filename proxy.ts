import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { homeForRole, isRestrictedForCoordinatorOrInstructor, matchesPublicPath } from "@/lib/routePolicy";
import { resolveEffectivePermissions } from "@/lib/permissions";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const isPublic = matchesPublicPath(pathname);
  const isApi = pathname.startsWith("/api/");

  if ((!token || token.revoked) && !isPublic) {
    if (isApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (token && !token.revoked && pathname === "/login") {
    return NextResponse.redirect(new URL(homeForRole(token.role as string | undefined), request.url));
  }

  // Scoped reports: instructors/coordinators with view_reports may open
  // /reports (the page/server actions scope + re-check server-side).
  const tokenPerms =
    (token?.permissions as string[] | undefined) ??
    resolveEffectivePermissions({ role: token?.role as string | undefined });
  const reportsAllowed =
    !pathname.startsWith("/reports") ||
    tokenPerms.includes("view_reports") ||
    tokenPerms.includes("export_reports_scoped");
  const examAppealsAllowed =
    pathname.startsWith("/interviews/exam") &&
    tokenPerms.includes("decide_appeals");

  const restrictedHit =
    isRestrictedForCoordinatorOrInstructor(pathname) &&
    !(pathname.startsWith("/reports") && reportsAllowed) &&
    !examAppealsAllowed;
  if ((token?.role === "coordinator" || token?.role === "instructor") && restrictedHit) {
    if (isApi) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.redirect(new URL(homeForRole(token.role as string | undefined), request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|[^/]+\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|ttf|eot|txt|xml|json)$).*)",
  ],
};
