import { defineConfig } from "drizzle-kit";

/** The multi-user schema. It has its own folder, so the current app and its migrations stay as they are until the switch. */
export default defineConfig({
  dialect: "postgresql",
  schema: ["./db/auth-schema.ts", "./db/planner-schema.ts"],
  out: "./drizzle-multi",
});
