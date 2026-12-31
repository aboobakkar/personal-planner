/** What row-level security costs, through PgBouncer, with and without a network delay between app and database. */
import { connect, createServer, type Socket } from "node:net";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { withUser } from "./with-user";

const USERS = 20, GOALS = 2_000, QUERIES = 8; // Today runs 8 queries
const url = (role: string, port: number) => `postgres://${role}:poc@127.0.0.1:${port}/poc`;

/** Passes data on after `ms` in each direction. */
function delayed(ms: number, port: number) {
  const later = (from: Socket, to: Socket) => {
    from.on("data", (data) => setTimeout(() => to.writable && to.write(data), ms));
    from.on("close", () => setTimeout(() => to.destroy(), ms));
    from.on("error", () => {});
  };
  return new Promise<() => void>((resolve) => {
    const server = createServer({ noDelay: true }, (client) => { const db = connect({ port: 56432, host: "127.0.0.1", noDelay: true }); later(client, db); later(db, client); });
    server.listen(port, "127.0.0.1", () => resolve(() => server.close()));
  });
}

async function median(runs: number, work: () => Promise<unknown>) {
  const times: number[] = [];
  for (let i = 0; i < runs + 10; i++) { const start = performance.now(); await work(); if (i >= 10) times.push(performance.now() - start); }
  return times.sort((x, y) => x - y)[Math.floor(runs / 2)];
}

async function main() {
  const admin = drizzle(new Pool({ connectionString: url("postgres", 55432), max: 1 }));
  await admin.execute(sql`insert into users (name) select 'm' || i from generate_series(1, ${USERS}::int) i`);
  await admin.execute(sql`insert into goals (user_id, title) select id, 'goal ' || i from users, generate_series(1, ${GOALS}::int) i`);
  // The same table without any policy, to compare with.
  await admin.execute(sql`create table plain_goals (like goals including all)`);
  await admin.execute(sql`insert into plain_goals select * from goals`);
  await admin.execute(sql`grant select on plain_goals to poc_app`);
  await admin.execute(sql`vacuum analyze`);
  const { rows: [{ id: user }] } = await admin.execute<{ id: string }>(sql`select id from users limit 1`);

  const query = (table: "goals" | "plain_goals") => sql`select id, title from ${sql.identifier(table)} where user_id = ${user} order by id desc limit 50`;
  const plan = await withUser(admin, user, async (tx) => { await tx.execute(sql`set local role poc_app`); return tx.execute<{ "QUERY PLAN": string }>(sql`explain (analyze, costs off) ${query("goals")}`); });
  console.log(plan.rows.map((row) => row["QUERY PLAN"]).join("\n"));

  for (const ms of [0, 1, 2.5]) {
    const port = 57432;
    const close = ms ? await delayed(ms, port) : () => {};
    const pool = new Pool({ connectionString: url("poc_app", ms ? port : 56432), max: 5 });
    const db: NodePgDatabase = drizzle(pool);
    await Promise.all(Array.from({ length: 5 }, () => db.execute(sql`select pg_sleep(0.01)`)));
    const eight = Array.from({ length: QUERIES });
    const runs = ms ? 60 : 300;
    const result = {
      "1 query, no RLS": await median(runs, async () => db.execute(query("plain_goals"))),
      "1 query, withUser": await median(runs, () => withUser(db, user, async (tx) => tx.execute(query("goals")))),
      "8 queries, no RLS, 5 connections": await median(runs, () => Promise.all(eight.map(async () => db.execute(query("plain_goals"))))),
      "8 queries, withUser, one connection": await median(runs, () => withUser(db, user, async (tx) => { for (let i = 0; i < QUERIES; i++) await tx.execute(query("goals")); })),
      "8 queries, 4 withUser side by side": await median(runs, () => Promise.all([0, 1, 2, 3].map(() => withUser(db, user, async (tx) => { await tx.execute(query("goals")); await tx.execute(query("goals")); })))),
      "8 queries in one statement, withUser": await median(runs, () => withUser(db, user, async (tx) => tx.execute(sql`select ${sql.join(eight.map(() => sql`(select json_agg(q) from (${query("goals")}) q)`), sql`, `)}`))),
    };
    console.log(`\nRound trip +${ms * 2} ms`);
    for (const [name, value] of Object.entries(result)) console.log(`  ${name.padEnd(38)} ${value.toFixed(2)} ms`);
    const pipelined = new Pool({ connectionString: url("poc_app", ms ? port : 56432), max: 5, pipeline: true });
    const fast: NodePgDatabase = drizzle(pipelined);
    await Promise.all(Array.from({ length: 5 }, () => fast.execute(sql`select pg_sleep(0.01)`)));
    const time = await median(runs, () => withUser(fast, user, (tx) => Promise.all(eight.map(async () => tx.execute(query("goals"))))));
    console.log(`  ${"8 queries, withUser, pipelined".padEnd(38)} ${time.toFixed(2)} ms`);
    await pipelined.end();
    await pool.end();
    close();
  }
  process.exit(0);
}
void main();
