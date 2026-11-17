/**
 * Knowledge Assistant v1 — chat module tables (separate database: CHAT_DATABASE_URL).
 *
 * The tables are created by migrations/chat/001_chat_module.sql, NOT by
 * `npm run db:push` (drizzle.config.ts points at shared/schema.ts only).
 * Keep this file and the SQL script in step.
 */
import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  primaryKey,
} from "drizzle-orm/pg-core";

/** One granted search API as stored on a role. */
export type ApiSnapshotItem = { name: string; secured: boolean };

export const chatUsers = pgTable("chat_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: varchar("username", { length: 100 }).notNull().unique(),
  displayName: varchar("display_name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }),
  passwordHash: text("password_hash").notNull(),
  securityGroups: text("security_groups").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  failedLogins: integer("failed_logins").notNull().default(0),
  lastFailedAt: timestamp("last_failed_at", { withTimezone: true }),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdBy: varchar("created_by", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatConsumerRoles = pgTable("chat_consumer_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  cbUserId: uuid("cb_user_id").notNull().unique(),
  /** The linked platform account (shown to admins only). */
  cbUsername: varchar("cb_username", { length: 255 }).notNull(),
  /** Business name people see everywhere, e.g. "Claims — Adjudication". */
  displayName: varchar("display_name", { length: 255 }),
  description: text("description"),
  industry: varchar("industry", { length: 100 }),
  businessFunction: varchar("business_function", { length: 100 }),
  passwordEnc: text("password_enc").notNull(),
  apiSnapshot: jsonb("api_snapshot").$type<ApiSnapshotItem[]>().notNull().default([]),
  apisRefreshedAt: timestamp("apis_refreshed_at", { withTimezone: true }),
  lastTokenOkAt: timestamp("last_token_ok_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdBy: varchar("created_by", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatUserRoles = pgTable(
  "chat_user_roles",
  {
    userId: uuid("user_id").notNull().references(() => chatUsers.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => chatConsumerRoles.id, { onDelete: "restrict" }),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const chatSessions = pgTable("chat_sessions", {
  id: varchar("id", { length: 64 }).primaryKey(),
  chatUserId: uuid("chat_user_id").notNull().references(() => chatUsers.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull().default("New Chat"),
  searchApiName: varchar("search_api_name", { length: 255 }),
  /** Profile that served the search; its current business name is resolved on read. */
  roleId: uuid("role_id").references(() => chatConsumerRoles.id, { onDelete: "set null" }),
  /** Fallback for conversations saved before access profiles had business names. */
  roleUsername: varchar("role_username", { length: 255 }),
  model: varchar("model", { length: 255 }),
  messages: jsonb("messages").$type<unknown[]>().notNull().default([]),
  messageCount: integer("message_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatLogins = pgTable("chat_logins", {
  tokenHash: text("token_hash").primaryKey(),
  chatUserId: uuid("chat_user_id").notNull().references(() => chatUsers.id, { onDelete: "cascade" }),
  cbUsername: varchar("cb_username", { length: 255 }),
  allowedPaths: jsonb("allowed_paths").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const chatSettings = pgTable("chat_settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: varchar("updated_by", { length: 255 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ChatUser = typeof chatUsers.$inferSelect;
export type ChatConsumerRole = typeof chatConsumerRoles.$inferSelect;
export type ChatSessionRow = typeof chatSessions.$inferSelect;
export type ChatLogin = typeof chatLogins.$inferSelect;

// ─── API shapes shared by the Express routes and the React screens ──────────

export interface ChatRoleApi extends ApiSnapshotItem {
  /** In /search-api/status right now. Only active APIs can be chatted with. */
  active: boolean;
}

export interface ChatRoleDto {
  id: string;
  cbUserId: string;
  /** Linked platform account — admin detail, never shown to demo users. */
  cbUsername: string;
  /** Business name; falls back to the account name when never set. */
  displayName: string;
  description: string | null;
  industry: string | null;
  businessFunction: string | null;
  apis: ChatRoleApi[];
  apisRefreshedAt: string | null;
  lastTokenOkAt: string | null;
  lastError: string | null;
  /** Live from /rbac/users; null when the account could not be looked up. */
  cbIsActive: boolean | null;
  userCount: number;
  createdAt: string;
}

export interface ChatUserDto {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  securityGroups: string[];
  isActive: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  roleIds: string[];
  createdAt: string;
}

export interface ConsumerAccountDto {
  userId: string;
  username: string;
  isActive: boolean;
  isTestAccount: boolean;
  linked: boolean;
}

export interface ChatMeDto {
  id: string;
  username: string;
  displayName: string;
  roles: { id: string; name: string }[];
  groupCount: number;
}

/** One entry of the admin-managed group catalog (chat_settings.security_groups). */
export interface SecurityGroupEntry {
  principal: string;
  /** Optional description, e.g. "Finance team". */
  label?: string | null;
}

export interface SecurityGroupDto {
  principal: string;
  label: string | null;
  /** False when a user holds it but it was never added to the catalog. */
  inCatalog: boolean;
  userCount: number;
}

export interface ChatSearchApiDto {
  name: string;
  secured: boolean;
  /** Business name of the access profile that serves this API. */
  roleLabel: string;
}
