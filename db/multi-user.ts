import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { multiUserMigrations, openServer, type Database } from "./connect";
import { appEnvironment, DatabaseSafetyError, parseTarget } from "./environment";

/** Connections for the multi-user app. Sign-in uses them now; the planner pages follow in step 6 of the plan. */
export type RuntimeRole = "planner_app" | "planner_auth";
export type Connections = {
  /** Planner tables. Shows nothing except inside withUser. */
  planner: Database;
  /** Sign-in, invites and feedback. */
  auth: Database;
  close: () => Promise<void>;
};

export const rolesSql = () => readFileSync(path.join(process.cwd(), "db", "roles.sql"), "utf8");

/** Refuses to work with a role that could see more than it should, whatever the settings say. */
export async function checkRole(db: Database, expected: RuntimeRole) {
  const own = expected === "planner_app";
  const { rows } = (await db.execute(sql`
    select 'it is not ' || ${expected}::text as problem where current_user <> ${expected}
    union all select 'it has administrator rights' from pg_roles
      where rolname = current_user and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
    union all select 'it is a member of ' || rolname from pg_roles where rolname <> current_user and pg_has_role(current_user, oid, 'member')
    union all select 'it owns ' || relname from pg_class where relowner = (select oid from pg_roles where rolname = current_user)
    union all select 'it can create objects' where has_schema_privilege('public', 'create')
    union all select 'it can use ' || relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
        and (relrowsecurity and relforcerowsecurity) <> ${own}
        and (has_table_privilege(oid, 'select, insert, update, delete, truncate') or has_any_column_privilege(oid, 'select, insert, update'))
    limit 5`)) as unknown as { rows: { problem: string }[] };
  if (rows.length > 0) throw new DatabaseSafetyError(`Unsafe database role for ${expected}: ${rows.map((row) => row.problem).join("; ")}.`);
}

/** Lets the embedded database, which has one all-powerful user, behave like a server with separate roles. */
function asRole(client: PGlite, role: string) {
  const enter = <T>(work: (tx: Transaction) => Promise<T>) =>
    client.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      return work(tx);
    });
  const query: PGlite["query"] = (text, params, options) => enter((tx) => tx.query(text, params, options));
  return { query, transaction: enter } as unknown as PGlite;
}

const running = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};
/** Two programs writing to one embedded database would damage it, so the second one is refused. */
function lock(dir: string) {
  const file = `${dir}.lock`;
  try {
    writeFileSync(file, String(process.pid), { flag: "wx" });
  } catch {
    const pid = Number(readFileSync(file, "utf8"));
    if (pid !== process.pid && pid > 0 && running(pid)) {
      throw new DatabaseSafetyError(`The local database is in use by another program. Stop "npm run dev" first. If nothing is running, delete ${file}.`);
    }
    writeFileSync(file, String(process.pid));
  }
  return () => rmSync(file, { force: true });
}

/** Where the embedded multi-user database lives. Never the folder of the single-user one. */
export const embeddedDir = (testDir?: string) =>
  !testDir ? path.join(process.cwd(), ".data", "multi-user", "pglite") : testDir === "memory://" ? testDir : `${testDir}-multi`;

/** An embedded database with the same roles, tables and policies as a server. */
export async function openEmbedded(dir: string) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  let unlock = () => {};
  if (dir !== "memory://") {
    mkdirSync(path.dirname(dir), { recursive: true });
    unlock = lock(dir);
  }
  const client = new PGlite(dir);
  await client.exec(rolesSql());
  const as = (role: string): Database => drizzle({ client: asRole(client, role) }) as unknown as Database;
  const runMigrations = async () => {
    await client.exec("set role planner_migrator");
    try {
      await migrate(drizzle({ client }), { migrationsFolder: multiUserMigrations });
    } finally {
      await client.exec("reset role");
    }
  };
  await runMigrations();
  return { as, admin: drizzle({ client }) as unknown as Database, migrate: runMigrations, close: () => client.close().finally(unlock) };
}

/** Opens one small pool per runtime role, or the embedded database when neither address is set. */
export async function connectMultiUser(env: Record<string, string | undefined> = process.env): Promise<Connections> {
  const { PLANNER_DATABASE_URL: plannerUrl, AUTH_DATABASE_URL: authUrl, PLANNER_TEST_DB: testDir } = env;
  if (env.VERCEL && testDir) throw new DatabaseSafetyError("PLANNER_TEST_DB is only for tests. Remove it from Vercel.");
  if (testDir || (!plannerUrl && !authUrl)) {
    if (env.VERCEL) throw new DatabaseSafetyError("PLANNER_DATABASE_URL and AUTH_DATABASE_URL are not set.");
    const { as, close } = await openEmbedded(embeddedDir(testDir));
    return { planner: as("planner_app"), auth: as("planner_auth"), close };
  }
  if (!plannerUrl || !authUrl) throw new DatabaseSafetyError("Set both PLANNER_DATABASE_URL and AUTH_DATABASE_URL, or neither.");
  const [a, b] = [parseTarget(plannerUrl, "PLANNER_DATABASE_URL"), parseTarget(authUrl, "AUTH_DATABASE_URL")];
  if (a.server !== b.server || a.port !== b.port || a.database !== b.database) {
    throw new DatabaseSafetyError("PLANNER_DATABASE_URL and AUTH_DATABASE_URL lead to different databases.");
  }

  const environment = appEnvironment(env);
  // Sends the queries of one transaction together. Only for speed: everything works the same without it.
  const planner = await openServer(plannerUrl, { environment, env, pipeline: env.PLANNER_DB_PIPELINE === "1" });
  const opened = [planner];
  try {
    const auth = await openServer(authUrl, { environment, env, max: 3 });
    opened.push(auth);
    await checkRole(planner.db, "planner_app");
    await checkRole(auth.db, "planner_auth");
    return { planner: planner.db, auth: auth.db, close: async () => void (await Promise.all(opened.map(({ close }) => close()))) };
  } catch (error) {
    await Promise.all(opened.map(({ close }) => close()));
    throw error;
  }
}

