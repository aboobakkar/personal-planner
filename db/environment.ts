import { readFileSync } from "node:fs";
import path from "node:path";
import { sql, type SQL } from "drizzle-orm";

/**
 * Keeps local work, tests and previews away from the production database. Two independent checks must both pass:
 * the connection string (before connecting) and a label stored in the database itself (before anything else runs).
 * A database without a label counts as production, so forgetting to label one is safe.
 */
export const ENVIRONMENTS = ["development", "preview", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];
export const isEnvironment = (value: unknown): value is Environment => ENVIRONMENTS.includes(value as Environment);

type Env = Record<string, string | undefined>;

export class DatabaseSafetyError extends Error {
  name = "DatabaseSafetyError";
}

/** `vercel env pull` writes Vercel's own variables into a local file. On Vercel itself there is no such file. */
function describedByFile(dir: string) {
  return [".env", ".env.local", ".env.production", ".env.production.local"].some((name) => {
    try {
      return /^\s*(export\s+)?VERCEL(_ENV)?\s*=/m.test(readFileSync(path.join(/* turbopackIgnore: true */ dir, name), "utf8"));
    } catch {
      return false; // no such file
    }
  });
}

/** Only a production deployment on Vercel is production. `next start` on a laptop is not, whatever NODE_ENV or a file says. */
export function appEnvironment(env: Env = process.env, dir = process.cwd()): Environment {
  if (env.VERCEL === "1" && env.NODE_ENV !== "development" && !describedByFile(dir)) {
    if (env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview") return env.VERCEL_ENV;
  }
  return "development";
}

/** pg lets these replace what the address says, so "allowed-host?host=other-host" would connect to other-host. */
const OVERRIDES = ["host", "hostaddr", "port", "user", "password", "database", "dbname", "db", "options", "service"];

/** Where a connection string leads. Error messages never contain the string, because it holds a password. */
export function parseTarget(url: string, name = "The connection string") {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new DatabaseSafetyError(`${name} is not a valid address.`);
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new DatabaseSafetyError(`${name} must start with postgres:// or postgresql://.`);
  const database = parsed.pathname.slice(1);
  if (!/^(\[[0-9a-f:]+\]|[a-z0-9._-]+)$/i.test(parsed.hostname) || !/^[\w-]+$/.test(database)) {
    throw new DatabaseSafetyError(`${name} must name a host and a database.`);
  }
  const override = [...parsed.searchParams.keys()].find((key) => OVERRIDES.includes(key.toLowerCase()));
  if (override) throw new DatabaseSafetyError(`${name} must not set "${override}" after the question mark.`);
  const host = parsed.hostname.toLowerCase();
  return {
    host,
    /** Neon's pooled and direct addresses differ only by this suffix. */
    server: host.replace(/^([^.]+)-pooler\./, "$1."),
    pooled: /^[^.]+-pooler\./.test(host),
    port: parsed.port || "5432",
    database,
    user: decodeURIComponent(parsed.username),
  };
}

const HELP = 'To work locally without a hosted database, leave PLANNER_DATABASE_URL and AUTH_DATABASE_URL empty. See "Databases" in README.md.';

/** Both roles of the app must reach the same database: an account in one and its data in another would never meet. */
export function checkPair(env: Env) {
  const { PLANNER_DATABASE_URL: planner, AUTH_DATABASE_URL: auth } = env;
  if (Boolean(planner) !== Boolean(auth)) throw new DatabaseSafetyError("Set both PLANNER_DATABASE_URL and AUTH_DATABASE_URL, or neither.");
  if (!planner || !auth) return;
  const [a, b] = [parseTarget(planner, "PLANNER_DATABASE_URL"), parseTarget(auth, "AUTH_DATABASE_URL")];
  if (a.server !== b.server || a.port !== b.port || a.database !== b.database) {
    throw new DatabaseSafetyError("PLANNER_DATABASE_URL and AUTH_DATABASE_URL lead to different databases.");
  }
}

/** First check: may this environment even open a connection to `url`? */
export function checkAddress(url: string, environment: Environment, env: Env = process.env) {
  // The live app relies on Vercel's settings, which `npm run db:check` examines before a deployment is built.
  if (environment === "production") return;
  const target = parseTarget(url);
  checkPair(env);
  if (/^(production|prod|main|master)$/i.test(env.NEON_BRANCH ?? "")) {
    throw new DatabaseSafetyError(`Refusing to connect: NEON_BRANCH is "${env.NEON_BRANCH}", and this is not the live app (${environment}). ${HELP}`);
  }
  const allowed = (env.NON_PRODUCTION_DB_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase().replace(/^([^.]+)-pooler\./, "$1."));
  if (!allowed.includes(target.server)) {
    throw new DatabaseSafetyError(`Refusing to connect: ${target.server} is not listed in NON_PRODUCTION_DB_HOSTS (${environment}). ${HELP}`);
  }
}

type Queryable = { execute: (query: SQL) => Promise<unknown> };
const PREFIX = "planner-environment=";
/** What PostgreSQL itself writes on a new "postgres" database. */
const DEFAULT_COMMENT = "default administrative connection database";

async function readComment(db: Queryable) {
  const result = (await db.execute(
    sql`select shobj_description(oid, 'pg_database') as label from pg_database where datname = current_database()`,
  )) as { rows: { label: string | null }[] };
  return result.rows[0]?.label ?? "";
}

const BRANCH_ID = /^[\w-]+$/;

/** Neon servers report which branch they run on; other servers give nothing. */
export async function readBranch(db: Queryable): Promise<string | undefined> {
  const result = (await db.execute(sql`select current_setting('neon.branch_id', true) as branch`)) as { rows: { branch: string | null }[] };
  return result.rows[0]?.branch || undefined;
}

/**
 * The label is a comment on the database, so it needs no table. On Neon it also names the branch it was written for:
 * a new branch may be a copy that includes the comment, and a copied label must not count.
 */
export async function readLabel(db: Queryable): Promise<Environment | undefined> {
  const comment = await readComment(db);
  if (!comment.startsWith(PREFIX)) return undefined;
  const [label, branch] = comment.slice(PREFIX.length).split(" branch=");
  if (!isEnvironment(label)) throw new DatabaseSafetyError(`Unknown environment label "${label}" on this database.`);
  return branch === (await readBranch(db)) ? label : undefined;
}

export async function writeLabel(db: Queryable, database: string, environment: Environment) {
  const comment = await readComment(db);
  if (comment && !comment.startsWith(PREFIX) && comment !== DEFAULT_COMMENT) {
    throw new DatabaseSafetyError("This database already has a comment that is not an environment label. Remove it first if it is not needed.");
  }
  const branch = await readBranch(db);
  if (branch && !BRANCH_ID.test(branch)) throw new DatabaseSafetyError("This server reports a branch id in an unexpected form.");
  const label = `${PREFIX}${environment}${branch ? ` branch=${branch}` : ""}`;
  await db.execute(sql`comment on database ${sql.identifier(database)} is ${sql.raw(`'${label}'`)}`);
}

/** Second check: does the database agree that it belongs to this environment? */
export async function checkLabel(db: Queryable, environment: Environment) {
  const label = await readLabel(db);
  if (label === environment) return;
  // The live database may still be unlabelled; that alone must not stop the live app.
  if (environment === "production" && label === undefined) return;
  throw new DatabaseSafetyError(
    label === undefined
      ? `Refusing to continue: this database has no environment label, so it is treated as production. If it is a ${environment} database, run "npm run db:label -- ${environment}".`
      : `Refusing to continue: this database is labelled "${label}", but this is ${environment}.`,
  );
}
