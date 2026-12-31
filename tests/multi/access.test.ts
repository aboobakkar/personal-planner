import { eq, getTableName, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { sessions, users } from "@/db/auth-schema";
import type { Database } from "@/db/connect";
import { checkRole } from "@/db/multi-user";
import * as planner from "@/db/planner-schema";
import { setUpAccount } from "@/db/starter";
import { withUser } from "@/db/with-user";
import { addUser, admin, app, auth, code, empty, fill, onServer, rows, tables, YEAR } from "./setup";

const [DENIED, FK] = ["42501", "23503"]; // 42501 is also what a policy answers
const named = tables.map((table) => [getTableName(table), table] as const);
const signInTables = ["users", "sessions", "accounts", "verifications", "rate_limits", "invites", "feedback", "deleted_accounts"];
const count = async (db: Pick<Database, "execute">, name: string, where = sql`true`) => (await rows<{ n: number }>(sql`select count(*)::int n from ${sql.identifier(name)} where ${where}`, db))[0].n;

let a: string, b: string, ofA: { habit: number; goal: number };
beforeAll(async () => {
  await empty();
  [a, b] = [await addUser("a@example.com"), await addUser("b@example.com")];
  // Also shows that the planner role can do everything it needs to for its own user.
  ofA = await withUser(app, a, async (tx) => (await setUpAccount(tx, a, { year: YEAR }), fill(a, tx)));
  await withUser(app, b, async (tx) => (await setUpAccount(tx, b, { year: YEAR }), fill(b, tx)));
});

describe("database roles", () => {
  it("have no administrator rights, and only backups may bypass row-level security", async () => {
    const found = await rows(sql`select rolname, rolsuper or rolcreaterole or rolcreatedb or rolreplication as admin, rolbypassrls,
      exists (select from pg_auth_members where member = r.oid) as member from pg_roles r where rolname like 'planner%' order by 1`);
    const role = (rolname: string, rolbypassrls = false) => ({ rolname, admin: false, rolbypassrls, member: false });
    expect(found).toEqual([role("planner_app"), role("planner_auth"), role("planner_maintenance", true), role("planner_migrator")]);
  });

  it("have exactly the rights they need", async () => {
    const found = await rows<{ role: string; name: string; rights: string }>(sql`
      select r.rolname as role, c.relname as name, string_agg(p, ' ' order by p) as rights
      from pg_roles r, pg_class c, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
      where r.rolname in ('planner_app', 'planner_auth', 'planner_maintenance') and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and has_table_privilege(r.oid, c.oid, p) group by 1, 2`);
    const rights = (role: string) => Object.fromEntries(found.filter((row) => row.role === role).map((row) => [row.name, row.rights]));
    const all = "delete insert select update";
    expect(rights("planner_app")).toEqual(Object.fromEntries(named.map(([name]) => [name, all])));
    expect(rights("planner_auth")).toEqual({
      sessions: all, accounts: all, verifications: all, rate_limits: all,
      users: "delete insert select", invites: "insert select", feedback: "insert select", deleted_accounts: "delete insert select", // and some columns, below
    });
    expect(rights("planner_maintenance")).toEqual(Object.fromEntries([...named.map(([name]) => name), ...signInTables].map((name) => [name, "select"])));

    const columns = await rows<{ name: string }>(sql`select table_name || '.' || column_name as name from information_schema.column_privileges
      where grantee = 'planner_auth' and privilege_type = 'UPDATE' and table_name in ('users', 'invites', 'feedback') order by 1`);
    expect(columns.map((row) => row.name)).toEqual([
      "feedback.handled_at", "invites.accepted_at", "invites.accepted_by", "invites.expires_at", "invites.revoked_at",
      "users.disabled_at", "users.email", "users.email_verified", "users.image", "users.last_active_on", "users.name", "users.updated_at",
    ]);
  });

  it.each([["planner", () => app], ["sign-in", () => auth]] as const)("give the %s role no way around the rules", async (_, db) => {
    for (const attempt of [
      sql`alter table tasks disable row level security`,
      sql`alter table users disable trigger use_invite`,
      sql`drop policy own_select on tasks`,
      sql`create or replace function current_user_id() returns uuid language sql as 'select null::uuid'`,
      sql`truncate tasks`,
      sql`truncate sessions`,
      sql`create table public.invites2 (id int)`,
      sql`create temporary table invites (id int)`,
      sql`create function public.f() returns int language sql security definer as 'select 1'`,
      sql`set session_replication_role = replica`,
      sql`select * from drizzle.__drizzle_migrations`,
      // The embedded database has one login for all roles, so only a server can refuse this.
      ...(onServer ? [sql`set role planner_migrator`, sql`set role planner_maintenance`] : []),
    ]) {
      expect(await code(db().execute(attempt)), JSON.stringify(attempt.queryChunks)).toBe(DENIED);
    }
  });

  it("are checked before the app uses them", async () => {
    await checkRole(app, "planner_app");
    await checkRole(auth, "planner_auth");
    await expect(checkRole(auth, "planner_app")).rejects.toThrow("not planner_app");
    await expect(checkRole(admin, "planner_app")).rejects.toThrow("administrator");
    // One forgotten setting is enough to be refused.
    for (const [role, db, breakIt, repair, message] of [
      ["planner_app", app, sql`alter table events no force row level security`, sql`alter table events force row level security`, "can use events"],
      ["planner_app", app, sql`grant select on users to planner_app`, sql`revoke select on users from planner_app`, "can use users"],
      ["planner_auth", auth, sql`grant select (title) on journal to planner_auth`, sql`revoke select (title) on journal from planner_auth`, "can use journal"],
      ["planner_auth", auth, sql`grant planner_maintenance to planner_auth`, sql`revoke planner_maintenance from planner_auth`, "member of planner_maintenance"],
      ["planner_app", app, sql`alter role planner_app bypassrls`, sql`alter role planner_app nobypassrls`, "administrator"],
    ] as const) {
      await admin.execute(breakIt);
      try {
        await expect(checkRole(db, role), message).rejects.toThrow(message);
      } finally {
        await admin.execute(repair);
      }
    }
    await checkRole(app, "planner_app");
    await checkRole(auth, "planner_auth");
  });
});

it("no database function runs with more rights than its caller", async () => {
  const functions = await rows<{ name: string; definer: boolean; language: string; path: string | null; open: boolean }>(sql`
    select proname as name, prosecdef as definer, lanname as language, array_to_string(proconfig, ',') as path,
      exists (select from aclexplode(coalesce(proacl, acldefault('f', proowner))) where grantee = 0) as open
    from pg_proc join pg_language l on l.oid = prolang where pronamespace = 'public'::regnamespace`);
  expect(functions.map((f) => f.name).sort()).toEqual(["check_new_session", "clear_old_rate_limits", "current_user_id", "end_sessions", "link_invite", "protect_owner", "remember_deletion", "use_invite"]);
  for (const f of functions) {
    expect([f.name, f.definer, f.open]).toEqual([f.name, false, false]);
    // Names inside a function must not be redirected. The one in plain SQL is bound to its functions when it is created.
    if (f.language === "plpgsql") expect(f.path).toBe("search_path=pg_catalog, public, pg_temp");
  }
  expect(await rows(sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm', 'f')`)).toEqual([]);
});

describe("row-level security, with no user filter in any query", () => {
  it("is on and forced for every planner table, with a rule for each kind of access", async () => {
    const found = await rows<{ name: string; on: boolean; rules: string }>(sql`
      select relname as name, relrowsecurity and relforcerowsecurity as on,
        (select string_agg(cmd, ' ' order by cmd) from pg_policies where tablename = relname and roles = '{planner_app}') as rules
      from pg_class where relname in ${named.map(([name]) => name)} and relkind = 'r'`);
    expect(found).toHaveLength(17);
    for (const row of found) expect(row).toEqual({ name: row.name, on: true, rules: "DELETE INSERT SELECT UPDATE" });
  });

  describe.each(named)("%s", (name, table) => {
    it("shows and changes only the user's own rows", async () => {
      const [mine, all] = [await count(admin, name, sql`user_id = ${a}`), await count(admin, name)];
      expect(mine).toBeGreaterThan(0);
      expect(all).toBeGreaterThan(mine);
      await withUser(app, a, async (tx) => {
        expect(await count(tx, name)).toBe(mine);
        expect(await count(tx, name, sql`user_id = ${b}`)).toBe(0);
        expect(await rows(sql`update ${table} set user_id = user_id returning 1`, tx)).toHaveLength(mine);
        expect(await rows(sql`update ${table} set user_id = user_id where user_id = ${b} returning 1`, tx)).toEqual([]);
        expect(await rows(sql`delete from ${table} where user_id = ${b} returning 1`, tx)).toEqual([]);
      });
      expect(await count(admin, name)).toBe(all);
    });
    it("refuses rows for someone else, and handing rows over", async () => {
      const [{ row }] = await rows<{ row: object }>(sql`select to_jsonb(t) as row from ${table} t where user_id = ${b} limit 1`);
      const copy = sql`insert into ${table} select * from jsonb_populate_record(null::${table}, ${JSON.stringify(row)}::jsonb)`;
      expect(await code(withUser(app, a, (tx) => tx.execute(copy)))).toBe(DENIED);
      expect(await code(withUser(app, a, (tx) => tx.execute(sql`update ${table} set user_id = ${b}`)))).toBe(DENIED);
      expect(await code(app.execute(copy))).toBe(DENIED); // no user at all
    });
    it("gives nothing without a user, nor to the sign-in role or the owner of the tables", async () => {
      expect(await count(app, name)).toBe(0);
      expect(await rows(sql`update ${table} set user_id = user_id returning 1`, app)).toEqual([]);
      expect(await rows(sql`delete from ${table} returning 1`, app)).toEqual([]);
      expect(await code(auth.execute(sql`select 1 from ${table}`))).toBe(DENIED);
      await admin.transaction(async (tx) => {
        await tx.execute(sql`set local role planner_migrator`);
        expect(await count(tx, name)).toBe(0);
      });
    });
  });

  it("refuses another user's parent with the same error as for one that does not exist", async () => {
    const asB = (work: Parameters<typeof withUser>[2]) => code(withUser(app, b, work));
    for (const id of [ofA.goal, 999_999]) expect(await asB((tx) => tx.insert(planner.goalSubtasks).values({ userId: b, goalId: id, title: "x" }))).toBe(FK);
    for (const id of [ofA.habit, 999_999]) expect(await asB((tx) => tx.insert(planner.habitLogs).values({ userId: b, habitId: id, date: "2027-03-03" }))).toBe(FK);
    for (const year of [2031]) expect(await asB((tx) => tx.insert(planner.goals).values({ userId: b, year, title: "x" }))).toBe(FK);
  });
  it("gives an error, not the rows, when a query asks to skip it", async () => {
    expect(await code(withUser(app, a, async (tx) => { await tx.execute(sql`set local row_security = off`); await tx.execute(sql`select * from tasks`); }))).toBe(DENIED);
  });
  it("keeps the planner role away from sign-in tables", async () => {
    for (const name of signInTables) expect(await code(withUser(app, a, (tx) => tx.execute(sql`select 1 from ${sql.identifier(name)}`))), name).toBe(DENIED);
  });
});

describe("withUser", () => {
  it("refuses ids that are not ids, and nested calls", async () => {
    for (const bad of ["", "1", `${a}' or true --`]) await expect(withUser(app, bad, async () => 1)).rejects.toThrow("needs a user id");
    await expect(withUser(app, a, () => withUser(app, b, async () => 1))).rejects.toThrow("already running");
  });
  it("undoes everything when a step fails", async () => {
    const before = await count(admin, "tasks");
    await expect(withUser(app, a, async (tx) => { await tx.insert(planner.tasks).values({ userId: a, title: "half-done", dueDate: "2027-02-01" }); throw new Error("ours"); })).rejects.toThrow("ours");
    expect(await count(admin, "tasks")).toBe(before);
    expect(await count(app, "tasks")).toBe(0);
  });
});

it("deleting an account as the sign-in role removes all of that person's rows and no others", async () => {
  const c = await addUser("c@example.com");
  await withUser(app, c, async (tx) => (await setUpAccount(tx, c, { year: YEAR }), fill(c, tx)));
  await auth.insert(sessions).values({ userId: c, token: "c", expiresAt: new Date(Date.now() + 60_000) });
  const others = await Promise.all(named.map(([name]) => count(admin, name, sql`user_id <> ${c}`)));
  await auth.delete(users).where(eq(users.id, c));
  for (const name of [...named.map(([name]) => name), "sessions", "accounts", "feedback"]) expect(await count(admin, name, sql`user_id = ${c}`), name).toBe(0);
  expect(await Promise.all(named.map(([name]) => count(admin, name)))).toEqual(others);
});
