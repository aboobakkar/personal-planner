import { defineConfig } from "@playwright/test";

/**
 * Two servers of the same production build (`npx next build` first), each with databases that are recreated for every run:
 * - closed: as this branch really is. People can sign in, and the planner is closed until step 6 of the multi-user plan.
 * - open: the planner with throwaway data, so that its own tests keep running meanwhile.
 */
const [OPEN, CLOSED] = [3917, 3918];
const server = (port: number, dir: string, env: Record<string, string>) => ({
  // `exec` so that stopping the shell stops the server too.
  command: `rm -rf ${dir} && npx tsx tests/e2e/prepare.ts && NODE_OPTIONS="--import ./tests/e2e/fake-google.mjs" exec node node_modules/next/dist/bin/next start -p ${port}`,
  // Not `url`: on WSL, probing a port nobody listens on hangs for minutes.
  wait: { stdout: /Ready in/ },
  // Empty strings, so that a developer's own .env cannot fill the gaps.
  env: {
    PLANNER_TEST_DB: `${dir}/pglite`, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", PLANNER_DATABASE_URL: "", AUTH_DATABASE_URL: "", APP_TIMEZONE: "Asia/Kolkata",
    BETTER_AUTH_URL: `http://localhost:${port}`, BETTER_AUTH_SECRET: "test-secret-".repeat(4), GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret", ...env,
  },
});
const signedOut = { cookies: [], origins: [] };

export default defineConfig({
  testDir: "tests/e2e",
  // One planner, one database: tests of the same server must not overlap.
  workers: 2,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  use: { baseURL: `http://localhost:${OPEN}`, timezoneId: "Asia/Kolkata", storageState: "test-results/session.json" },
  projects: [
    { name: "login", testMatch: "login.setup.ts", use: { storageState: signedOut } },
    { name: "app", testMatch: "*.spec.ts", testIgnore: "sign-in.spec.ts", dependencies: ["login"], workers: 1 },
    { name: "closed", testMatch: "sign-in.spec.ts", workers: 1, use: { baseURL: `http://localhost:${CLOSED}`, storageState: signedOut } },
  ],
  webServer: [server(OPEN, ".data/e2e", { PLANNER_UNSCOPED_TEST: "1" }), server(CLOSED, ".data/e2e-closed", { PLANNER_UNSCOPED_TEST: "" })],
});
