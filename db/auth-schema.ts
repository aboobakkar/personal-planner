import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * People and sign-in, for the multi-user app. The first five tables have the shape Better Auth expects, and the tests compare them.
 * Only the sign-in role will use these tables. Rules that must always hold are triggers in drizzle-multi/0001_people_rules.sql.
 */
const id = () => uuid("id").primaryKey().defaultRandom();
const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time("created_at").notNull().defaultNow();
const updatedAt = () => time("updated_at").notNull().defaultNow();
const userId = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    /** Set from the invite. Better Auth does not know this column, so no request can fill it in. */
    role: text("role", { enum: ["owner", "member"] }).notNull().default("member"),
    /** Setting this ends the person's sessions and prevents new ones. */
    disabledAt: time("disabled_at"),
    /** The last day the person opened the app. Not the time, and nothing about what they did. */
    lastActiveOn: date("last_active_on", { mode: "string" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("users_role", sql`${t.role} in ('owner', 'member')`),
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
    uniqueIndex("users_one_owner").on(t.role).where(sql`${t.role} = 'owner'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: userId(),
    token: text("token").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    /** Always empty: see lib/better-auth.ts. */
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

/** Which Google account belongs to which user. The token columns are required by Better Auth and always empty. */
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: userId(),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user").on(t.userId), uniqueIndex("accounts_provider_account").on(t.providerId, t.accountId)],
);

/** Sign-ins in progress. */
export const verifications = pgTable(
  "verifications",
  { id: id(), identifier: text("identifier").notNull(), value: text("value").notNull(), expiresAt: time("expires_at").notNull(), createdAt: createdAt(), updatedAt: updatedAt() },
  (t) => [index("verifications_identifier").on(t.identifier)],
);

/** The keys contain visitors' addresses. Rows older than a day are removed by a trigger. */
export const rateLimits = pgTable(
  "rate_limits",
  { id: id(), key: text("key").notNull().unique(), count: integer("count").notNull(), lastRequest: bigint("last_request", { mode: "number" }).notNull() },
  (t) => [index("rate_limits_last_request").on(t.lastRequest)],
);

/** Who may create an account. Used up by the database when the account is created. */
export const invites = pgTable(
  "invites",
  {
    id: id(),
    email: text("email").notNull(),
    role: text("role", { enum: ["owner", "member"] }).notNull().default("member"),
    expiresAt: time("expires_at").notNull().default(sql`now() + interval '14 days'`),
    revokedAt: time("revoked_at"),
    acceptedAt: time("accepted_at"),
    /** Deleting the account also deletes the invite, and the address with it. */
    acceptedBy: uuid("accepted_by").unique().references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("invites_role", sql`${t.role} in ('owner', 'member')`),
    check("invites_email_lowercase", sql`${t.email} = lower(${t.email})`),
    uniqueIndex("invites_one_open").on(t.email).where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
  ],
);

/** Written by a user, read by the owner. */
export const feedback = pgTable(
  "feedback",
  { id: id(), userId: userId(), message: text("message").notNull(), page: text("page").notNull().default(""), handledAt: time("handled_at"), createdAt: createdAt() },
  (t) => [index("feedback_user").on(t.userId), check("feedback_length", sql`char_length(${t.message}) between 1 and 2000`)],
);

/** Only the id of a deleted account, for 35 days, so that restoring a backup does not bring the person back. Filled by a trigger. */
export const deletedAccounts = pgTable("deleted_accounts", { id: uuid("id").primaryKey(), deletedAt: time("deleted_at").notNull().defaultNow() });
