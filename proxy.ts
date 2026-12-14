import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password", "/student-portal", "/verify"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const isPublic = PUBLIC_PATHS.some((path) => pathname.startsWith(path));

  if (!token && !isPublic) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (token && pathname === "/login") {
    const dest = ['admin', 'system_admin'].includes(token.role as string) ? "/admin" : (token.role === "instructor" ? "/instructor" : "/coordinator");
    return NextResponse.redirect(new URL(dest, request.url));
  }

  if ((token?.role === "coordinator" || token?.role === "instructor") && pathname.startsWith("/admin")) {
    return NextResponse.redirect(new URL(token?.role === "instructor" ? "/instructor" : "/coordinator", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
