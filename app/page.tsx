import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, homePathForRole } from "@/lib/auth";

export default async function Home() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }
  redirect(homePathForRole(session.user.role));
}
