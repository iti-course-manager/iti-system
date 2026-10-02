import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import type { UserRole } from "@/lib/types";
import { getSystemUsers } from "@/lib/users";
import { avatarUrlFor } from "@/lib/userProfile";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "ITI Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials.password) return null;
        
        const users = await getSystemUsers();
        const user = users.find((entry) => entry.email === credentials.email.toLowerCase().trim());
        
        if (!user) return null;
        
        const isValid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!isValid) return null;
        
        const userFromSheet = { ...user, AssignedRounds: user.assignedRounds?.join(',') || "" };
        const roundsArray = userFromSheet.AssignedRounds ? userFromSheet.AssignedRounds.split(',').map((r: string) => r.trim()).filter(Boolean) : [];
        
        return {
          id: user.email,
          name: user.name.trim() || user.email.split("@")[0],
          email: user.email,
          avatar: user.avatar,
          role: user.role as UserRole,
          assignedRounds: roundsArray,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  // @ts-expect-error NextAuth v4 types don't include trustHost but the runtime uses it
  trustHost: true,
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.name = user.name;
        token.assignedRounds = user.assignedRounds;
        token.picture = avatarUrlFor(user.avatar) || undefined;
      } else if (trigger === "update" && typeof token.id === "string") {
        // Profile edits call session.update(): refresh token fields from the sheet.
        const users = await getSystemUsers();
        const fresh = users.find((u) => u.email === token.id);
        if (fresh) {
          token.name = fresh.name.trim() || fresh.email.split("@")[0];
          token.role = fresh.role as UserRole;
          token.assignedRounds = fresh.assignedRounds;
          token.picture = avatarUrlFor(fresh.avatar) || undefined;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id as string;
        session.user.assignedRounds = token.assignedRounds as string[] | undefined;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export function homePathForRole(role: UserRole): string {
  if (['admin', 'system_admin'].includes(role)) return "/admin";
  if (role === "instructor") return "/classroom";
  return "/coordinator";
}
