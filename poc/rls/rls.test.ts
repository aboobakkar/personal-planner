import { sql, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRuntimeRole, withUser } from "./with-user";

// Fixed local addresses: this suite cannot be pointed at a hosted database.
const at = (role: string, port: number) => `postgres://${role}:poc@127.0.0.1:${port}/poc`;
const DIRECT = 55432;
const POOLED = 56432; // PgBouncer in transaction mode with only 2 server connections

/** Sends queries of one transaction together instead of waiting for each answer. Run the suite with and without it. */
const pipeline = process.env.PIPELINE === "1";

const pools: Pool[] = [];
function open(role: string, port: number, max = 20) {
  const pool = new Pool({ connectionString: at(role, port), max, pipeline });
  pool.on("error", () => {}); // some tests kill connections on purpose
  pools.push(pool);
  return drizzle(pool);
}
const app = open("poc_app", POOLED);
const auth = open("poc_auth", POOLED);
const admin = open("postgres", DIRECT, 2);

type Runner = Pick<NodePgDatabase, "execute">;
const rows = async <T extends Record<string, unknown>>(db: Runner, query: SQL) => (await db.execute<T>(query)).rows;
/** The PostgreSQL error code, which drizzle wraps. */
const code = (run: Promise<unknown>) => run.then(() => "no error", (e: { code?: string; cause?: { code?: string } }) => e.cause?.code ?? e.code ?? String(e));
const [RLS, FK, DENIED] = ["42501", "23503", "42501"];

const newUser = async (name: string) => (await rows<{ id: string }>(auth, sql`insert into users (name) values (${name}) returning id`))[0].id;
const addGoal = (user: string, title: string) =>
  withUser(app, user, async (tx) => (await rows<{ id: number }>(tx, sql`insert into goals (user_id, title) values (${user}, ${title}) returning id`))[0].id);

let a: string, b: string, goalA: number, goalB: number;
beforeAll(async () => {
  [a, b] = [await newUser("A"), await newUser("B")];
  [goalA, goalB] = [await addGoal(a, "a-goal"), await addGoal(b, "b-goal")];
});
afterAll(() => Promise.all(pools.map((pool) => pool.end())));

/** Asks every server connection, many times over, whether a user was left behind. */
async function expectNoLeftovers() {
  const seen = await Promise.all(
    Array.from({ length: 40 }, () => rows<{ pid: number; left: string | null; n: number }>(app, sql`select pg_backend_pid() pid, current_setting('app.user_id', true) as left, (select count(*)::int from goals) n, pg_sleep(0.005)`)),
  );
  expect(new Set(seen.map(([row]) => row.pid)).size).toBe(2);
  expect(seen.every(([row]) => !row.left && row.n === 0)).toBe(true);
}

describe("roles", () => {
  it("accepts the runtime role and rejects the others", async () => {
    await expect(checkRuntimeRole(app)).resolves.toBeUndefined();
    await expect(checkRuntimeRole(admin)).rejects.toThrow("bypass");
    await expect(checkRuntimeRole(open("poc_migrator", DIRECT, 1))).rejects.toThrow("owns goals");
  });
  it("gives the runtime role no way around the policies", async () => {
    for (const attempt of [
      sql`alter table goals disable row level security`,
      sql`drop policy own_select on goals`,
      sql`set role poc_migrator`,
      sql`truncate goals`,
      sql`select * from users`,
      sql`create table public.x (id int)`,
    ]) {
      expect(await code(app.execute(attempt))).toBe(DENIED);
    }
    // Asking to skip the policies gives an error, not the rows.
    expect(await code(withUser(app, a, async (tx) => { await tx.execute(sql`set local row_security = off`); await tx.execute(sql`select * from goals`); }))).toBe(DENIED);
  });
  it("binds the table owner too, and keeps the sign-in role out of planner tables", async () => {
    expect(await rows(open("poc_migrator", DIRECT, 1), sql`select * from goals`)).toEqual([]);
    expect(await code(auth.execute(sql`select * from goals`))).toBe(DENIED);
  });
});

describe("isolation, with no user filter in any query", () => {
  it("hides the other user's rows and leaves them unchanged", async () => {
    await withUser(app, a, async (tx) => {
      expect(await rows(tx, sql`select title from goals`)).toEqual([{ title: "a-goal" }]);
      expect(await rows(tx, sql`select * from goals where id = ${goalB}`)).toEqual([]);
      expect(await rows(tx, sql`update goals set title = 'stolen' where id = ${goalB} returning id`)).toEqual([]);
      expect(await rows(tx, sql`delete from goals where id = ${goalB} returning id`)).toEqual([]);
      expect(await rows(tx, sql`select count(*)::int n from goals`)).toEqual([{ n: 1 }]);
    });
    expect(await rows(admin, sql`select title from goals where id = ${goalB}`)).toEqual([{ title: "b-goal" }]);
  });
  it("refuses to create rows for someone else or hand rows over", async () => {
    expect(await code(withUser(app, a, (tx) => tx.execute(sql`insert into goals (user_id, title) values (${b}, 'planted')`)))).toBe(RLS);
    expect(await code(withUser(app, a, (tx) => tx.execute(sql`update goals set user_id = ${b} where id = ${goalA}`)))).toBe(RLS);
  });
  it("refuses another user's parent, with the same error as for a parent that does not exist", async () => {
    const attach = (goal: number) => code(withUser(app, a, (tx) => tx.execute(sql`insert into goal_subtasks (user_id, goal_id, title) values (${a}, ${goal}, 'x')`)));
    expect(await attach(goalB)).toBe(FK);
    expect(await attach(999_999)).toBe(FK);
    expect(await attach(goalA)).toBe("no error");
  });
  it("lets two users have the same points entry, also when it is updated on conflict", async () => {
    const add = (user: string, points: number) => withUser(app, user, (tx) => tx.execute(sql`insert into point_events values (${user}, 'review:2027-02', ${points}) on conflict (user_id, source) do update set points = excluded.points`));
    await add(a, 50); await add(b, 10); await add(a, 60);
    expect(await withUser(app, a, (tx) => rows(tx, sql`select points from point_events`))).toEqual([{ points: 60 }]);
    expect(await withUser(app, b, (tx) => rows(tx, sql`select points from point_events`))).toEqual([{ points: 10 }]);
  });
  it("removes everything of a deleted user and nothing else", async () => {
    const c = await newUser("C");
    const goal = await addGoal(c, "c-goal");
    await withUser(app, c, (tx) => tx.execute(sql`insert into goal_subtasks (user_id, goal_id, title) values (${c}, ${goal}, 'x')`));
    await auth.execute(sql`delete from users where id = ${c}`);
    expect(await rows(admin, sql`select (select count(*)::int from goals where user_id = ${c}) + (select count(*)::int from goal_subtasks where user_id = ${c}) n`)).toEqual([{ n: 0 }]);
    expect(await rows(admin, sql`select count(*)::int n from goals where user_id in (${a}, ${b})`)).toEqual([{ n: 2 }]);
  });
});

describe("missing user", () => {
  it("reads nothing and writes nothing", async () => {
    await expectNoLeftovers();
    expect(await rows(app, sql`update goals set title = 'x' returning id`)).toEqual([]);
    expect(await rows(app, sql`delete from goals returning id`)).toEqual([]);
    expect(await code(app.execute(sql`insert into goals (user_id, title) values (${a}, 'x')`))).toBe(RLS);
  });
  it("refuses ids that are not ids, and nested calls", async () => {
    for (const bad of ["", "1", `${a}' or true --`]) await expect(withUser(app, bad, async () => 1)).rejects.toThrow("needs a user id");
    await expect(withUser(app, a, () => withUser(app, b, async () => 1))).rejects.toThrow("already running");
  });
});

describe("connection pooling", () => {
  it("really shares server connections between users", async () => {
    // Control: the unsafe form must leak here. If it did not, the other tests in this group would prove nothing.
    const pool = new Pool({ connectionString: at("poc_app", POOLED), max: 1 });
    await pool.query("select set_config('app.user_id', $1, false)", [a]);
    await pool.end();
    const seen = await Promise.all(Array.from({ length: 20 }, () => rows<{ n: number }>(app, sql`select count(*)::int n, pg_sleep(0.005) from goals`)));
    expect(seen.some(([row]) => row.n === 1)).toBe(true);
    await Promise.all(Array.from({ length: 20 }, () => app.execute(sql`select set_config('app.user_id', '', false), pg_sleep(0.01)`)));
    await expectNoLeftovers();
  });
  it("keeps 20 users apart over 600 overlapping requests", async () => {
    const users = await Promise.all(Array.from({ length: 20 }, (_, i) => newUser(`u${i}`)));
    await Promise.all(users.map((user) => addGoal(user, user)));
    const usersPerConnection = new Map<number, Set<string>>();
    await Promise.all(
      Array.from({ length: 600 }, async (_, i) => {
        if (i % 4 === 0) return expect(await rows(app, sql`select * from goals`)).toEqual([]); // a request that forgot its user
        const user = users[i % users.length];
        await withUser(app, user, async (tx) => {
          const [{ pid }] = await rows<{ pid: number }>(tx, sql`select pg_backend_pid() pid, pg_sleep(${(i % 5) / 1000})`);
          expect(await rows(tx, sql`select title from goals`)).toEqual([{ title: user }]);
          expect(await rows(tx, sql`select pg_backend_pid() pid`)).toEqual([{ pid }]);
          usersPerConnection.set(pid, (usersPerConnection.get(pid) ?? new Set()).add(user));
        });
      }),
    );
    expect(usersPerConnection.size).toBe(2);
    for (const shared of usersPerConnection.values()) expect(shared.size).toBeGreaterThan(5);
    await expectNoLeftovers();
  });
  it.runIf(pipeline)("keeps users apart when a transaction sends its queries together, also when one of them fails", async () => {
    await Promise.all(
      Array.from({ length: 200 }, async (_, i) => {
        const [user, title] = i % 2 ? [a, "a-goal"] : [b, "b-goal"];
        const read = (tx: Runner) => rows(tx, sql`select title from goals`);
        if (i % 5 === 0) return expect(await code(withUser(app, user, (tx) => Promise.all([read(tx), rows(tx, sql`select 1 / 0`), read(tx)])))).toBe("22012");
        expect(await withUser(app, user, (tx) => Promise.all([read(tx), read(tx), read(tx)]))).toEqual(Array(3).fill([{ title }]));
      }),
    );
    await expectNoLeftovers();
  });
  it("keeps users apart with named prepared statements", async () => {
    const pool = new Pool({ connectionString: at("poc_app", POOLED), max: 4 });
    // More than 5 runs each, after which PostgreSQL may reuse one plan for everyone.
    await Promise.all(
      Array.from({ length: 80 }, async (_, i) => {
        const [user, title] = i % 2 ? [a, "a-goal"] : [b, "b-goal"];
        const client = await pool.connect();
        await client.query("begin");
        await client.query({ name: "ctx", text: "select set_config('app.user_id', $1, true)", values: [user] });
        const result = await client.query({ name: "goals", text: "select title from goals where id > $1", values: [0] });
        await client.query("commit");
        client.release();
        expect(result.rows).toEqual([{ title }]);
      }),
    );
    await pool.end();
  });
});

describe("transactions that end badly leave no user and no rows behind", () => {
  const insert = sql`insert into goals (user_id, title) values (${sql.raw("current_user_id()")}, 'half-done')`;
  const failing: [string, () => Promise<unknown>][] = [
    ["an error in our code", () => withUser(app, a, async (tx) => { await tx.execute(insert); throw new Error("ours"); })],
    ["an SQL error", () => withUser(app, a, async (tx) => { await tx.execute(insert); await tx.execute(sql`select 1 / 0`); })],
    ["a timeout", () => withUser(app, a, async (tx) => { await tx.execute(insert); await tx.execute(sql`set local statement_timeout = 50`); await tx.execute(sql`select pg_sleep(5)`); })],
    ["a cancelled query", () => withUser(app, a, async (tx) => {
      await tx.execute(insert);
      const [{ pid }] = await rows<{ pid: number }>(tx, sql`select pg_backend_pid() pid`);
      setTimeout(() => void admin.execute(sql`select pg_cancel_backend(${pid})`).then(() => {}), 50);
      await tx.execute(sql`select pg_sleep(5)`);
    })],
    ["a client that disappears", async () => {
      const client = new Client(at("poc_app", POOLED));
      client.on("error", () => {});
      await client.connect();
      await client.query("begin");
      await client.query("select set_config('app.user_id', $1, true)", [a]);
      await client.query("insert into goals (user_id, title) values ($1, 'half-done')", [a]);
      (client as unknown as { connection: { stream: { destroy: () => void } } }).connection.stream.destroy();
      await new Promise((resolve) => setTimeout(resolve, 200));
      throw new Error("gone");
    }],
  ];
  it.each(failing)("%s", async (_, run) => {
    await expect(run()).rejects.toThrow();
    await expectNoLeftovers();
    expect(await rows(admin, sql`select * from goals where title = 'half-done'`)).toEqual([]);
  });
  it("an undone inner step keeps the outer user", async () => {
    await withUser(app, a, async (tx) => {
      await tx.transaction(async (inner) => { await inner.execute(insert); await inner.execute(sql`select 1 / 0`); }).catch(() => {});
      expect(await rows(tx, sql`select title from goals`)).toEqual([{ title: "a-goal" }]);
    });
  });
});
