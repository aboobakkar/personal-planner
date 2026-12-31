import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "next-env.d.ts", ".data/**", "public/sw.js"]),
  {
    // Pages and actions reach planner data only through asUser(), which takes the user from the session.
    files: ["app/**", "components/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: "db/(connections|connect|multi-user|with-user)$", message: "Use asUser() from @/db/planner." }] }],
    },
  },
]);
