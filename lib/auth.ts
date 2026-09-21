import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import type { UserRole } from "@/lib/types";

interface AppUser {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

function configuredUsers(): AppUser[] {
  return [
    {
      id: "admin",
      name: "ITI Admin",
      email: process.env.ADMIN_EMAIL ?? "admin@iti.local",
      password: process.env.ADMIN_PASSWORD ?? "admin123",
      role: "admin",
    },
    {
      id: "coordinator",
      name: "Course Coordinator",
      email: process.env.COORDINATOR_EMAIL ?? "coordinator@iti.local",
      password: process.env.COORDINATOR_PASSWORD ?? "coord123",
      role: "coordinator",
    },
  ];
}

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
        const user = configuredUsers().find(
          (entry) =>
            entry.email.toLowerCase() === credentials.email.toLowerCase() &&
            entry.password === credentials.password,
        );
        if (!user) return null;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  // @ts-expect-error NextAuth v4 types don't include trustHost but the runtime uses it
  trustHost: true,
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export function homePathForRole(role: UserRole): string {
  return role === "admin" ? "/admin" : "/coordinator";
}
