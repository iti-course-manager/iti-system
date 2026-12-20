import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import type { UserRole } from "@/lib/types";
import { getSystemUsers } from "@/lib/users";
import { avatarUrlFor } from "@/lib/userProfile";
import { checkRateLimit } from "@/lib/rateLimit";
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

        const targetEmail = credentials.email.toLowerCase().trim();
        const limit = checkRateLimit(`staff-login:email:${targetEmail}`, 10, 15 * 60_000);
        if (!limit.allowed) return null;

        // Sheets is authoritative for user CRUD/password resets/round revocations;
        // fail closed if Sheets is unavailable (never fall back to stale DB hashes).
        const sheetUsers = await getSystemUsers();
        const user =
          sheetUsers.find((entry) => entry.email === targetEmail) ?? null;

        if (!user) return null;

        const isValid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!isValid) return null;

        const roundsArray = user.assignedRounds
          ? user.assignedRounds.map((r: string) => r.trim()).filter(Boolean)
          : [];

        return {
          id: user.email,
          name: user.name.trim() || user.email.split("@")[0],
          email: user.email,
          avatar: user.avatar,
          role: user.role as UserRole,
          assignedRounds: roundsArray,
          theme: user.theme,
          animationsEnabled: user.animationsEnabled,
          accentColor: user.accentColor,
          pwFingerprint: user.passwordHash.slice(-12),
        };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  // @ts-expect-error NextAuth v4 types don't include trustHost but the runtime uses it
  trustHost: true,
  callbacks: {
    async jwt({ token, user, trigger }) {
      const REVALIDATE_MS = 60_000;
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.name = user.name;
        token.assignedRounds = user.assignedRounds;
        token.picture = avatarUrlFor(user.avatar) || undefined;
        token.theme = user.theme;
        token.animationsEnabled = user.animationsEnabled;
        token.accentColor = user.accentColor;
        token.pwFingerprint = (user as { pwFingerprint?: string }).pwFingerprint;
        token.revalidatedAt = Date.now();
        token.revoked = false;
      } else if (
        typeof token.id === "string" &&
        (trigger === "update" ||
          !token.revalidatedAt ||
          Date.now() - Number(token.revalidatedAt) > REVALIDATE_MS)
      ) {
        // Revalidate role, rounds, password hash, and account existence against authoritative SystemUsers.
        const sheetUsers = await getSystemUsers();
        if (sheetUsers.length > 0) {
          const fresh = sheetUsers.find((u) => u.email === token.id);
          const pwChanged =
            typeof token.pwFingerprint === "string" &&
            token.pwFingerprint.length > 0 &&
            fresh &&
            fresh.passwordHash.slice(-12) !== token.pwFingerprint;
          if (!fresh || pwChanged) {
            token.revoked = true;
            delete (token as { role?: UserRole }).role;
            token.assignedRounds = [];
          } else {
            token.revoked = false;
            token.name = fresh.name.trim() || fresh.email.split("@")[0];
            token.role = fresh.role as UserRole;
            token.assignedRounds = fresh.assignedRounds ?? [];
            token.picture = avatarUrlFor(fresh.avatar) || undefined;
            token.theme = fresh.theme;
            token.animationsEnabled = fresh.animationsEnabled;
            token.accentColor = fresh.accentColor;
          }
          token.revalidatedAt = Date.now();
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.revoked || !token.role) {
        return null as unknown as typeof session;
      }
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id as string;
        session.user.assignedRounds = token.assignedRounds as string[] | undefined;
        // Propagate the photo + appearance prefs (header avatar read this).
        session.user.image = (token.picture as string | undefined) ?? null;
        session.user.theme = token.theme as string | undefined;
        session.user.animationsEnabled = token.animationsEnabled as boolean | undefined;
        session.user.accentColor = token.accentColor as string | undefined;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export function homePathForRole(role: UserRole): string {
  if (['admin', 'system_admin'].includes(role)) return "/admin";
  if (role === "instructor") return "/instructor";
  return "/coordinator";
}
