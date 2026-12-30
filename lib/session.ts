import { cache } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const getCachedSession = cache(() => getServerSession(authOptions));

export async function getRequiredSession() {
  const session = await getCachedSession();
  if (!session?.user || !session.user.role) {
    throw new Error("Unauthorized");
  }
  return session;
}
