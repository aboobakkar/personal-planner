import { defineConfig } from "@playwright/test";

const PORT = 3917;

/** Runs against a production build (`npx next build` first) and a database that is recreated for every run. */
export default defineConfig({
  testDir: "tests/e2e",
  // One planner, one database: tests that change data must not overlap.
  workers: 1,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: "Asia/Kolkata", storageState: "test-results/session.json" },
  projects: [
    { name: "login", testMatch: "login.setup.ts", use: { storageState: { cookies: [], origins: [] } } },
    { name: "app", testMatch: "*.spec.ts", dependencies: ["login"] },
  ],
  webServer: {
    // `exec` so that stopping the shell stops the server too.
    command: `rm -rf .data/e2e && exec node node_modules/next/dist/bin/next start -p ${PORT}`,
    // Not `url`: on WSL, probing a port nobody listens on hangs for minutes.
    wait: { stdout: /Ready in/ },
    env: { PLANNER_TEST_DB: ".data/e2e/pglite", DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", APP_PASSWORD: "test-pin", AUTH_SECRET: "test-secret-0123456789", APP_TIMEZONE: "Asia/Kolkata" },
  },
});
