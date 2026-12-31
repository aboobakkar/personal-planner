import { defineConfig } from "@playwright/test";

const PORT = 3917;
const signedOut = { cookies: [], origins: [] };

/** Runs against a production build (`npx next build` first) and a database that is recreated for every run. */
export default defineConfig({
  testDir: "tests/e2e",
  // Tests of the planner share one person's data, so they must not overlap. The sign-in tests use other people.
  workers: 2,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: "Asia/Kolkata", storageState: "test-results/session.json" },
  projects: [
    { name: "login", testMatch: "login.setup.ts", use: { storageState: signedOut } },
    { name: "planner", testMatch: "*.spec.ts", testIgnore: "sign-in.spec.ts", dependencies: ["login"], workers: 1 },
    { name: "people", testMatch: "sign-in.spec.ts", dependencies: ["login"], workers: 1, use: { storageState: signedOut } },
  ],
  webServer: {
    // `exec` so that stopping the shell stops the server too.
    command: `rm -rf .data/e2e && npx tsx tests/e2e/prepare.ts && NODE_OPTIONS="--import ./tests/e2e/fake-google.mjs" exec node node_modules/next/dist/bin/next start -p ${PORT}`,
    // Not `url`: on WSL, probing a port nobody listens on hangs for minutes.
    wait: { stdout: /Ready in/ },
    // Empty strings, so that a developer's own .env cannot fill the gaps.
    env: {
      PLANNER_TEST_DB: ".data/e2e/pglite", PLANNER_DATABASE_URL: "", AUTH_DATABASE_URL: "", APP_TIMEZONE: "Asia/Kolkata",
      BETTER_AUTH_URL: `http://localhost:${PORT}`, BETTER_AUTH_SECRET: "test-secret-".repeat(4), GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret",
    },
  },
});
