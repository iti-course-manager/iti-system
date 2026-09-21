import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest } from "next/server";

const nextAuthHandler = NextAuth(authOptions);

const handler = (req: NextRequest, ctx: unknown) => {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const protocol = req.headers.get("x-forwarded-proto") || "http";
  
  if (host) {
    process.env.NEXTAUTH_URL = `${protocol}://${host}`;
  }
  
  // Call the appropriate method from the NextAuth handler object
  if (req.method === "POST") {
    return nextAuthHandler.POST(req, ctx);
  }
  return nextAuthHandler.GET(req, ctx);
};

export { handler as GET, handler as POST };
