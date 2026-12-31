import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["poc/rls/*.test.ts"], testTimeout: 20_000 } });
