import { bigint, boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * Initial Postgres schema scaffold for incremental LokiJS -> Postgres migration.
 * LokiJS remains the default runtime until DATA_BACKEND=postgres cutover paths are complete.
 */

export const appUsers = pgTable(
  "app_users",
  {
    email: text("email").primaryKey(),
    passwordHash: text("password_hash").notNull().default(""),
    role: text("role").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    nationalId: text("national_id").notNull().default(""),
    avatar: text("avatar").notNull().default(""),
    assignedRounds: jsonb("assigned_rounds").$type<string[]>().notNull().default([]),
    customRoleCode: text("custom_role_code"),
    customPermissions: jsonb("custom_permissions").$type<string[]>().notNull().default([]),
    profileComplete: boolean("profile_complete").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("app_users_role_idx").on(t.role)],
);

export const mobileTokens = pgTable(
  "mobile_tokens",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull().default(""),
    tokenHash: text("token_hash").notNull(),
    label: text("label").notNull().default("mobile"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("mobile_tokens_hash_uidx").on(t.tokenHash),
    index("mobile_tokens_email_idx").on(t.email),
  ],
);

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    key: text("key").primaryKey(),
    count: bigint("count", { mode: "number" }).notNull().default(0),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rate_limit_buckets_expires_idx").on(t.expiresAt)],
);

export const syncJobState = pgTable("sync_job_state", {
  name: text("name").primaryKey(),
  lockedBy: text("locked_by"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastError: text("last_error"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
});

export const kvState = pgTable("kv_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const courseProfiles = pgTable("course_profiles", {
  course: text("course").primaryKey(),
  displayName: text("display_name").notNull().default(""),
  category: text("category").notNull().default(""),
  durationHours: text("duration_hours").notNull().default(""),
  description: text("description").notNull().default(""),
  syllabus: text("syllabus").notNull().default(""),
  notes: text("notes").notNull().default(""),
  outcomes: jsonb("outcomes").$type<string[]>().notNull().default([]),
  modules: jsonb("modules").$type<unknown[]>().notNull().default([]),
  resources: jsonb("resources").$type<unknown[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").notNull().default(""),
});

export const collectionDocuments = pgTable(
  "collection_documents",
  {
    collection: text("collection").notNull(),
    key: text("key").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("collection_documents_collection_key_uidx").on(t.collection, t.key),
    index("collection_documents_collection_idx").on(t.collection),
  ],
);
