import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

// Nothing answers at this address, so a script that got as far as connecting would report a different error.
const HOSTED = "postgres://u:s3cret@live.invalid/db";

function run(script: string, args: string[], env: Record<string, string>) {
  const { PATH, HOME } = process.env;
  // Empty strings, so that a developer's own .env cannot fill the gaps.
  const base = { APP_PASSWORD: "", MIGRATION_DATABASE_URL: "", DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", NEON_BRANCH: "", NON_PRODUCTION_DB_HOSTS: "", PLANNER_TEST_DB: "", VERCEL: "", VERCEL_ENV: "", CI: "", PLANNER_DATABASE_URL: "", AUTH_DATABASE_URL: "", BETTER_AUTH_URL: "", BETTER_AUTH_SECRET: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" };
  const result = spawnSync("npx", ["tsx", `scripts/${script}.ts`, ...args], { env: { NODE_ENV: "test", PATH, HOME, ...base, ...env }, encoding: "utf8" });
  const output = result.stdout + result.stderr;
  expect(output).not.toContain("s3cret");
  return { ok: result.status === 0, output };
}

it("setup refuses hosted databases it does not know, builds, and the old settings", () => {
  expect(run("setup-db", [], { MIGRATION_DATABASE_URL: HOSTED })).toMatchObject({ ok: false, output: expect.stringContaining("not listed") });
  expect(run("setup-db", [], { MIGRATION_DATABASE_URL: HOSTED, VERCEL: "1", VERCEL_ENV: "production" })).toMatchObject({ ok: false, output: expect.stringContaining("Builds do not change") });
  // The address of the earlier app is not used, even when it is the only one there.
  expect(run("setup-db", [], { DATABASE_URL: HOSTED, DATABASE_URL_UNPOOLED: HOSTED })).toMatchObject({ ok: false, output: expect.stringContaining("MIGRATION_DATABASE_URL is not set") });
}, 30_000);

it("the build check stops previews with an unknown database and unclear environments", () => {
  const signIn = { PLANNER_DATABASE_URL: HOSTED, AUTH_DATABASE_URL: HOSTED, BETTER_AUTH_URL: "https://planner.example", BETTER_AUTH_SECRET: "s3cret".repeat(6), GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s3cret" };
  const vercel = { VERCEL: "1", CI: "1", ...signIn };
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "preview" })).toMatchObject({ ok: false, output: expect.stringContaining("not listed") });
  expect(run("check-db", ["--vercel"], signIn)).toMatchObject({ ok: false, output: expect.stringContaining("System Environment Variables") });
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production" })).toMatchObject({ ok: true });
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production", PLANNER_DATABASE_URL: "", AUTH_DATABASE_URL: "" })).toMatchObject({ ok: false, output: expect.stringContaining("not set for Production") });
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production", PLANNER_TEST_DB: "x" })).toMatchObject({ ok: false, output: expect.stringContaining("only for tests") });
  expect(run("check-db", [], {})).toMatchObject({ ok: true, output: expect.stringContaining("embedded") });
  expect(run("check-db", [], {}).output).toContain("Sign-in will not work yet: BETTER_AUTH_URL");
  for (const [name, value] of [["DATABASE_URL", HOSTED], ["DATABASE_URL_UNPOOLED", HOSTED], ["APP_PASSWORD", "s3cret"]]) {
    expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production", [name]: value })).toMatchObject({ ok: false, output: expect.stringContaining(`Remove ${name}`) });
  }
  // The live app must not be replaced by one that nobody can sign in to.
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production", GOOGLE_CLIENT_SECRET: "" })).toMatchObject({ ok: false, output: expect.stringContaining("GOOGLE_CLIENT_SECRET") });
  expect(run("check-db", ["--vercel"], { ...vercel, VERCEL_ENV: "production", AUTH_DATABASE_URL: "" })).toMatchObject({ ok: false, output: expect.stringContaining("AUTH_DATABASE_URL") });
}, 30_000);

it("production commands ignore the ordinary settings and builds", () => {
  for (const [script, args] of [["migrate-production", ["--apply"]], ["label-db", ["production"]]] as const) {
    expect(run(script, [...args], { DATABASE_URL: HOSTED })).toMatchObject({ ok: false, output: expect.stringContaining("PRODUCTION_MIGRATION_URL") });
    expect(run(script, [...args], { PRODUCTION_MIGRATION_URL: HOSTED, CI: "1" })).toMatchObject({ ok: false, output: expect.stringContaining("never run in a build") });
  }
}, 30_000);

it("a backup is only ever restored onto this computer", () => {
  expect(run("verify-backup", ["x.dump"], {})).toMatchObject({ ok: false, output: expect.stringContaining("RESTORE_CHECK_URL") });
  expect(run("verify-backup", ["x.dump"], { RESTORE_CHECK_URL: HOSTED })).toMatchObject({ ok: false, output: expect.stringContaining("on this computer") });
}, 30_000);
