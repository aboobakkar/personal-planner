import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as tables from "@/db/auth-schema";
import type { AuthSettings } from "./auth-settings";

/**
 * Google sign-in for the multi-user app. Pages and actions use it through requireUser() in lib/auth.ts.
 * It proves who someone is. What they may see is decided by the scoped queries and by row-level security.
 */

const DAY = 60 * 60 * 24;

/** Messages can quote addresses and database values, so only a code is logged: ours, PostgreSQL's, or the kind of error. */
function logCode(error: unknown) {
  const { body, cause, code, name } = (error ?? {}) as { body?: { code?: string }; cause?: { code?: string }; code?: string; name?: string };
  console.error(`Sign-in problem: ${body?.code ?? cause?.code ?? code ?? name ?? "unknown"}`);
}

type AuthOptions = {
  /** Closed unless asked for. Even when open, the database only accepts invited addresses (drizzle-multi/0001_people_rules.sql). */
  allowSignUp?: boolean;
};

/** `db` must be the connection of the sign-in role, which cannot read planner tables. */
export function createAuth(db: Parameters<typeof drizzleAdapter>[0], settings: AuthSettings, { allowSignUp = false }: AuthOptions = {}) {
  return betterAuth({
    appName: "Life Planner",
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      // Off by default. Needed so that a user and their Google account are saved together or not at all.
      transaction: true,
      schema: { user: tables.users, session: tables.sessions, account: tables.accounts, verification: tables.verifications, rateLimit: tables.rateLimits },
    }),
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: settings.googleClientId,
        clientSecret: settings.googleClientSecret,
        prompt: "select_account",
        includeGrantedScopes: false,
        disableSignUp: !allowSignUp,
        // Only the full redirect flow; not a token handed in by the browser.
        disableIdTokenSignIn: true,
        requireEmailVerification: true,
      },
    },
    user: {
      // Read with every session. `input: false`: a request can never set them.
      additionalFields: {
        role: { type: "string", required: false, input: false },
        disabledAt: { type: "date", required: false, input: false },
        lastActiveOn: { type: "string", required: false, input: false },
      },
      validateUserInfo: ({ user }) => (user.emailVerified === true ? undefined : { error: "sign_in_refused" }),
    },
    account: {
      // One Google account per user, never joined by a matching address.
      accountLinking: { enabled: false },
      updateAccountOnSignIn: false,
    },
    session: {
      expiresIn: 30 * DAY,
      // A session lasts 30 days from signing in. Extending it would need a new cookie, which a page cannot set.
      disableSessionRefresh: true,
      // Every check reads the database, so an ended session or disabled account stops at once.
      cookieCache: { enabled: false },
    },
    // The memory default would give every server its own count.
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60, customRules: { "/sign-in/social": { window: 60, max: 10 } } },
    databaseHooks: {
      // Data we do not need is not kept: Google's picture and tokens, and the address a session came from.
      user: { create: { before: async (user) => ({ data: { ...user, image: null } }) } },
      account: {
        create: {
          before: async (account) => ({
            data: { ...account, accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null },
          }),
        },
      },
      session: { create: { before: async (session) => ({ data: { ...session, ipAddress: null } }) } },
    },
    onAPIError: { errorURL: "/login", onError: (error) => logCode(error) },
    advanced: {
      // Said explicitly, because Better Auth turns both checks off by itself when a variable named TEST is set.
      disableCSRFCheck: false,
      disableOriginCheck: false,
      database: { generateId: "uuid" },
      // Vercel overwrites this header, so visitors cannot choose their own address.
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
      useSecureCookies: settings.baseURL.startsWith("https:"),
    },
    telemetry: { enabled: false },
    logger: { level: "error", log: (_level, _message, ...details) => logCode(details.find((detail) => detail instanceof Error)) },
  });
}
export type Auth = ReturnType<typeof createAuth>;

const BASE = "/api/auth";
/** Everything a browser may ask of Better Auth. An allowlist, so that an upgrade or a plugin cannot open another door. */
const OPEN = new Set([`POST ${BASE}/sign-in/social`, `GET ${BASE}/callback/google`, `POST ${BASE}/sign-out`]);

export async function handleAuthRequest(auth: Pick<Auth, "handler">, request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!OPEN.has(`${request.method} ${pathname}`)) return new Response(null, { status: 404 });
  let response: Response;
  try {
    response = await auth.handler(request);
  } catch (error) {
    logCode(error);
    response = new Response(null, { status: 500 });
  }
  // People arrive at the callback with a full page load, so a failure must lead to a page and not to a bare error.
  if (request.method === "GET" && (response.status < 300 || response.status >= 400)) {
    response = new Response(null, { status: 302, headers: { Location: "/login?error=failed" } });
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
