import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import type { UserRole } from "@/lib/types";
import { getSystemUsers } from "@/lib/users";
import { avatarUrlFor } from "@/lib/userProfile";
import { checkRateLimit, effectiveIpLimit, getClientIpFromHeaders } from "@/lib/rateLimit";
import { customPermissionsForRoleCode } from "@/lib/roleStore";
import { resolveEffectivePermissions } from "@/lib/permissions";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "ITI Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials.password) return null;

        const targetEmail = credentials.email.toLowerCase().trim();
        const headerSource = req?.headers ? new Headers(req.headers as Record<string, string>) : new Headers();
        const ip = getClientIpFromHeaders(headerSource);
        const ipSprayLimit = checkRateLimit(`staff-login:ip:${ip}`, effectiveIpLimit(ip, 40), 15 * 60_000);
        if (!ipSprayLimit.allowed) return null;
        const limit = checkRateLimit(`staff-login:ip-email:${ip}:${targetEmail}`, 10, 15 * 60_000);
        if (!limit.allowed) return null;

        // DB is primary for users (getSystemUsers reads the DB collection and
        // falls back to Sheets only when empty); fail closed if neither has
        // the account (never fall back to stale hashes).
        const sheetUsers = await getSystemUsers();
        const user =
          sheetUsers.find((entry) => entry.email === targetEmail) ?? null;

        if (!user) return null;

        const isValid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!isValid) {
          // Audit failed attempts for real accounts only (never arbitrary
          // emails, which would be an unbounded Sheets-write vector).
          void (async () => {
            try {
              const { logActivity } = await import("@/lib/activityLogStore");
              await logActivity({
                actor: user.email,
                action: "login-failed",
                round: "",
                detail: "Invalid password",
              });
            } catch {
              /* audit is best-effort */
            }
          })();
          return null;
        }

        const roundsArray = user.assignedRounds
          ? user.assignedRounds.map((r: string) => r.trim()).filter(Boolean)
          : [];

        const customPermissions = user.customRoleCode
          ? await customPermissionsForRoleCode(user.customRoleCode).catch(() => user.customPermissions ?? [])
          : user.customPermissions ?? [];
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
          customRoleCode: user.customRoleCode ?? null,
          customPermissions,
          permissions: resolveEffectivePermissions({ role: user.role, customPermissions }),
          pwFingerprint: user.passwordHash.slice(-12),
        };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  events: {
    async signIn({ user }) {
      const email = String(user?.email || "").toLowerCase().trim();
      if (!email) return;
      try {
        const { logActivity } = await import("@/lib/activityLogStore");
        await logActivity({ actor: email, action: "login", round: "", detail: "Credentials sign-in" });
      } catch {
        /* audit is best-effort */
      }
    },
    async signOut({ token }) {
      const email = String(token?.id || token?.email || "").toLowerCase().trim();
      if (!email) return;
      try {
        const { logActivity } = await import("@/lib/activityLogStore");
        await logActivity({ actor: email, action: "logout", round: "", detail: "Session ended" });
      } catch {
        /* audit is best-effort */
      }
    },
  },
  // @ts-expect-error NextAuth v4 types don't include trustHost but the runtime uses it
  trustHost: true,
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Revalidate on each JWT callback so role/permission/assignment changes
      // propagate immediately for web sessions (mobile API also reads DB per request).
      const REVALIDATE_MS = 0;
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.name = user.name;
        token.assignedRounds = user.assignedRounds;
        token.picture = avatarUrlFor(user.avatar) || undefined;
        token.theme = user.theme;
        token.animationsEnabled = user.animationsEnabled;
        token.accentColor = user.accentColor;
        token.customRoleCode = user.customRoleCode ?? null;
        token.permissions = user.permissions;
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
            token.customRoleCode = fresh.customRoleCode ?? null;
            token.permissions = resolveEffectivePermissions({
              role: fresh.role,
              customPermissions: fresh.customRoleCode
                ? await customPermissionsForRoleCode(fresh.customRoleCode).catch(() => fresh.customPermissions ?? [])
                : fresh.customPermissions ?? [],
            });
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
        session.user.permissions = (token.permissions as string[] | undefined) ??
          resolveEffectivePermissions({ role: token.role as string });
        session.user.customRoleCode = (token.customRoleCode as string | null | undefined) ?? null;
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
