import type { UserRole } from "@/lib/types";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: UserRole;
      assignedRounds?: string[];
      theme?: string;
      animationsEnabled?: boolean;
      accentColor?: string;
      permissions?: string[];
      customRoleCode?: string | null;
    };
  }

  interface User {
    id: string;
    role: UserRole;
    assignedRounds?: string[];
    avatar?: string;
    theme?: string;
    animationsEnabled?: boolean;
    accentColor?: string;
    permissions?: string[];
    customRoleCode?: string | null;
    customPermissions?: string[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    assignedRounds?: string[];
    theme?: string;
    animationsEnabled?: boolean;
    accentColor?: string;
    permissions?: string[];
    customRoleCode?: string | null;
  }
}
