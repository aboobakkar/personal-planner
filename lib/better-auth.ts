import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as tables from "@/db/auth-schema";

/**
 * Google sign-in for the multi-user app. Not connected to any page or route yet: the PIN is still the way in.
 * It proves who someone is. What they may see is decided by the scoped queries and by row-level security.
 */
export type AuthSettings = { baseURL: string; secret: string; googleClientId: string; googleClientSecret: string };

const DAY = 60 * 60 * 24;

/** Stops instead of starting with a missing or weak setting. Messages name the setting, never its value. */
export function readAuthSettings(env: Record<string, string | undefined> = process.env): AuthSettings {
  const read = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is not set.`);
    return value;
  };
  const url = URL.parse(read("BETTER_AUTH_URL"));
  const local = url?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!url || url.pathname !== "/" || (url.protocol !== "https:" && !local)) {
    throw new Error("BETTER_AUTH_URL must be the site's https:// address, without a path.");
  }
  const secret = read("BETTER_AUTH_SECRET");
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must have at least 32 characters (openssl rand -hex 32).");
  return { baseURL: url.origin, secret, googleClientId: read("GOOGLE_CLIENT_ID"), googleClientSecret: read("GOOGLE_CLIENT_SECRET") };
}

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
      validateUserInfo: ({ user }) => (user.emailVerified === true ? undefined : { error: "sign_in_refused" }),
    },
    account: {
      // One Google account per user, never joined by a matching address.
      accountLinking: { enabled: false },
      updateAccountOnSignIn: false,
    },
    session: {
      expiresIn: 30 * DAY,
      updateAge: DAY,
      // Every check reads the database, so an ended session or disabled account stops at once.
      cookieCache: { enabled: false },
    },
    // The memory default would give every server its own count.
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60, customRules: { "/sign-in/social": { window: 60, max: 10 } } },
    databaseHooks: {
      // Data we do not need is not kept: Google's tokens, and the address a session came from.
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
  if (!OPEN.has(`${request.method} ${new URL(request.url).pathname}`)) return new Response(null, { status: 404 });
  const response = await auth.handler(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
