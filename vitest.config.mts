import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname),
      // Next.js provides this module at build time; outside it, it only throws.
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    include: ["tests/{unit,db,multi}/**/*.test.ts"],
    // Each file starts its own database, which is slow on a busy machine.
    hookTimeout: 30_000,
    maxWorkers: 3,
    // An in-memory database, whatever .env or the shell says.
    env: { PLANNER_TEST_DB: "memory://", DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", APP_PASSWORD: "test-pin", AUTH_SECRET: "test-secret-0123456789" },
  },
});
