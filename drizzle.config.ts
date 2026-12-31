import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./db/auth-schema.ts", "./db/planner-schema.ts"],
  out: "./drizzle-multi",
});
