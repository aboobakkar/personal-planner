import { sql } from "drizzle-orm";
import { Client, Pool } from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { connectMultiUser } from "@/db/multi-user";
import { goals, planningYears } from "@/db/planner-schema";
import { withUser } from "@/db/with-user";
import { addUser, address, admin, app, auth, code, DIRECT, empty, invite, onServer, rows, signUp, YEAR } from "./setup";
import { sessions, users } from "@/db/auth-schema";

/** Needs real connections that are shared between people, so it runs only on a server: npm run test:server */
describe.runIf(onServer)("shared connections", () => {
  let a: string, b: string;
  const addGoal = (userId: string, title: string) =>
    withUser(app, userId, async (tx) => {
      await tx.insert(planningYears).values({ userId, year: YEAR }).onConflictDoNothing();
      await tx.insert(goals).values({ userId, year: YEAR, title });
    });
  const titles = sql`select title from goals`;
  beforeAll(async () => {
    await empty();
    [a, b] = [await addUser("a@example.com"), await addUser("b@example.com")];
    await addGoal(a, "a-goal");
    await addGoal(b, "b-goal");
  });

  /** Asks both server connections, many times over, whether a user was left behind. The app's own pool has 5 connections. */
  async function expectNoLeftovers() {
    const query = sql`select pg_backend_pid() pid, current_setting('app.user_id', true) as left, (select count(*)::int from goals) n, pg_sleep(0.005)`;
    const seen = await Promise.all(Array.from({ length: 40 }, () => rows<{ pid: number; left: string | null; n: number }>(query, app)));
    expect(new Set(seen.map(([row]) => row.pid)).size).toBe(2);
    expect(seen.every(([row]) => !row.left && row.n === 0)).toBe(true);
  }

  it("really are shared: a user set for the session does leak", async () => {
    // Control. If this did not leak, the other tests here would prove nothing.
    const pool = new Pool({ connectionString: address("planner_app"), max: 1 });
    await pool.query("select set_config('app.user_id', $1, false)", [a]);
    await pool.end();
    const seen = await Promise.all(Array.from({ length: 20 }, () => rows<{ n: number }>(sql`select count(*)::int n, pg_sleep(0.005) from goals`, app)));
    expect(seen.some(([row]) => row.n === 1)).toBe(true);
    await Promise.all(Array.from({ length: 20 }, () => app.execute(sql`select set_config('app.user_id', '', false), pg_sleep(0.01)`)));
    await expectNoLeftovers();
  });

  it("keep 20 users apart over 600 overlapping requests", async () => {
    const ids = await Promise.all(Array.from({ length: 20 }, (_, i) => addUser(`u${i}@example.com`)));
    await Promise.all(ids.map((id) => addGoal(id, id)));
    const usersPerConnection = new Map<number, Set<string>>();
    await Promise.all(
      Array.from({ length: 600 }, async (_, i) => {
        if (i % 4 === 0) return expect(await rows(titles, app)).toEqual([]); // a request that forgot its user
        const id = ids[i % ids.length];
        await withUser(app, id, async (tx) => {
          const [{ pid }] = await rows<{ pid: number }>(sql`select pg_backend_pid() pid, pg_sleep(${(i % 5) / 1000})`, tx);
          expect(await Promise.all([rows(titles, tx), rows(titles, tx)])).toEqual([[{ title: id }], [{ title: id }]]);
          usersPerConnection.set(pid, (usersPerConnection.get(pid) ?? new Set()).add(id));
        });
      }),
    );
    expect(usersPerConnection.size).toBe(2);
    for (const shared of usersPerConnection.values()) expect(shared.size).toBeGreaterThan(5);
    await expectNoLeftovers();
  }, 30_000); // 600 transactions over two connections take about 5 seconds, which is also the usual limit

  const halfDone = sql`insert into goals (user_id, year, title) values (current_user_id(), ${YEAR}, 'half-done')`;
  it.each<[string, () => Promise<unknown>]>([
    ["an error in our code", () => withUser(app, a, async (tx) => { await tx.execute(halfDone); throw new Error("ours"); })],
    ["an SQL error", () => withUser(app, a, async (tx) => { await tx.execute(halfDone); await tx.execute(sql`select 1 / 0`); })],
    ["one failing query among several sent together", () => withUser(app, a, async (tx) => { await tx.execute(halfDone); await Promise.all([rows(titles, tx), rows(sql`select 1 / 0`, tx), rows(titles, tx)]); })],
    ["a timeout", () => withUser(app, a, async (tx) => { await tx.execute(halfDone); await tx.execute(sql`set local statement_timeout = 50`); await tx.execute(sql`select pg_sleep(5)`); })],
    ["a cancelled query", () => withUser(app, a, async (tx) => {
      await tx.execute(halfDone);
      const [{ pid }] = await rows<{ pid: number }>(sql`select pg_backend_pid() pid`, tx);
      setTimeout(() => void admin.execute(sql`select pg_cancel_backend(${pid})`).then(() => {}), 50);
      await tx.execute(sql`select pg_sleep(5)`);
    })],
    ["a client that disappears", async () => {
      const client = new Client(address("planner_app"));
      client.on("error", () => {});
      await client.connect();
      await client.query("begin");
      await client.query("select set_config('app.user_id', $1, true)", [a]);
      await client.query("insert into goals (user_id, year, title) values ($1, $2, 'half-done')", [a, YEAR]);
      (client as unknown as { connection: { stream: { destroy: () => void } } }).connection.stream.destroy();
      await new Promise((resolve) => setTimeout(resolve, 200));
      throw new Error("gone");
    }],
  ])("keep nothing after %s", async (_, run) => {
    await expect(run()).rejects.toThrow();
    await expectNoLeftovers();
    expect(await rows(sql`select * from goals where title = 'half-done'`)).toEqual([]);
  });

  it("let one invite be used once, by sign-ups that really overlap", async () => {
    await invite("race@example.com");
    const results = await Promise.all(Array.from({ length: 20 }, () => code(signUp("race@example.com"))));
    expect(results.filter((result) => result === "no error")).toHaveLength(1);
    expect(results.filter((result) => result === "INV01")).toHaveLength(19);
  });

  it("leave no session behind when an account is disabled during a sign-in", async () => {
    const ids = await Promise.all(Array.from({ length: 15 }, (_, i) => addUser(`d${i}@example.com`)));
    await Promise.all(ids.flatMap((id) => [
      ...Array.from({ length: 4 }, () => code(auth.insert(sessions).values({ userId: id, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) }))),
      auth.update(users).set({ disabledAt: new Date() }).where(sql`id = ${id}`).then(() => {}),
    ]));
    expect(await rows(sql`select s.id from sessions s join users u on u.id = s.user_id where u.disabled_at is not null`)).toEqual([]);
  });
});

describe.runIf(onServer)("the app's connections", () => {
  const env = { PLANNER_DATABASE_URL: address("planner_app"), AUTH_DATABASE_URL: address("planner_auth"), NON_PRODUCTION_DB_HOSTS: "127.0.0.1" };
  it("are refused with swapped, administrator or half-set addresses", async () => {
    const connect = (change: object) => connectMultiUser({ ...env, ...change });
    await expect(connect({ PLANNER_DATABASE_URL: env.AUTH_DATABASE_URL })).rejects.toThrow("not planner_app");
    await expect(connect({ AUTH_DATABASE_URL: address("planner_migrator", DIRECT), PLANNER_DATABASE_URL: address("planner_app", DIRECT) })).rejects.toThrow("not planner_auth");
    await expect(connect({ PLANNER_DATABASE_URL: address("postgres", DIRECT), AUTH_DATABASE_URL: address("planner_auth", DIRECT) })).rejects.toThrow("administrator");
    await expect(connect({ AUTH_DATABASE_URL: "" })).rejects.toThrow("Set both");
    await expect(connect({ NON_PRODUCTION_DB_HOSTS: "" })).rejects.toThrow("not listed");
  });
});
it("the app's connections never fall back to the embedded database on Vercel", async () => {
  await expect(connectMultiUser({ VERCEL: "1", VERCEL_ENV: "production" })).rejects.toThrow("not set");
  await expect(connectMultiUser({ VERCEL: "1", PLANNER_TEST_DB: "memory://" })).rejects.toThrow("only for tests");
});
