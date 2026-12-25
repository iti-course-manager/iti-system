import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { homeForRole, isRestrictedForCoordinatorOrInstructor, matchesPublicPath } from "@/lib/routePolicy";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const isPublic = matchesPublicPath(pathname);

  if ((!token || token.revoked) && !isPublic) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (token && !token.revoked && pathname === "/login") {
    return NextResponse.redirect(new URL(homeForRole(token.role as string | undefined), request.url));
  }

  if ((token?.role === "coordinator" || token?.role === "instructor") && isRestrictedForCoordinatorOrInstructor(pathname)) {
    return NextResponse.redirect(new URL(homeForRole(token.role as string | undefined), request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|[^/]+\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|ttf|eot|txt|xml|json)$).*)",
  ],
};
