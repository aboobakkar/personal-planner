/**
 * Checks the database settings without connecting. Runs before `npm run dev` and before every build on Vercel,
 * so that a preview holding production settings fails here instead of going live.
 */
import { loadEnvConfig } from "@next/env";
import { appEnvironment, checkAddress, checkPair, DatabaseSafetyError, parseTarget } from "../db/environment";
import { readAuthSettings } from "../lib/auth-settings";
import { fail } from "./prompt";

/** The live app needs all of it. Without this check, a deployment would replace the current app and then let nobody in. */
function checkSignIn(environment: string, env: NodeJS.ProcessEnv) {
  const addresses = ["PLANNER_DATABASE_URL", "AUTH_DATABASE_URL"].filter((name) => env[name]);
  if (environment === "production" && addresses.length < 2) throw new DatabaseSafetyError("PLANNER_DATABASE_URL and AUTH_DATABASE_URL are not both set for Production in Vercel.");
  if (addresses.length === 1) throw new DatabaseSafetyError("Set both PLANNER_DATABASE_URL and AUTH_DATABASE_URL, or neither.");
  for (const name of addresses) checkAddress(env[name]!, environment as Parameters<typeof checkAddress>[1]);
  try {
    readAuthSettings(env);
  } catch (error) {
    if (environment === "production") throw error;
    console.log(`Sign-in will not work yet: ${(error as Error).message} See "Google sign-in" in README.md.`);
  }
}

function main() {
  const onVercel = process.argv.includes("--vercel");
  // A file must not be able to describe what kind of deployment this is.
  if (!onVercel) loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  const env = process.env;
  if (onVercel && (env.VERCEL !== "1" || !["production", "preview"].includes(env.VERCEL_ENV ?? ""))) {
    throw new DatabaseSafetyError('Cannot tell which environment this is. In Vercel, turn on "Automatically expose System Environment Variables".');
  }
  const environment = onVercel ? appEnvironment({ ...env, NODE_ENV: "production" }) : "development";
  if (env.PLANNER_TEST_DB && !onVercel) return console.log("Database: throwaway (PLANNER_TEST_DB).");
  if (onVercel && env.PLANNER_TEST_DB) throw new DatabaseSafetyError("PLANNER_TEST_DB is only for tests. Remove it from Vercel.");
  checkSignIn(environment, env);
  if (environment === "production" && !env.DATABASE_URL) throw new DatabaseSafetyError("DATABASE_URL is not set for Production in Vercel.");
  if (!env.DATABASE_URL) return console.log(onVercel ? "Database: none set for this environment." : "Database: embedded (.data/pglite).");
  checkPair(env);
  checkAddress(env.DATABASE_URL, environment);
  console.log(`Database: ${parseTarget(env.DATABASE_URL, "DATABASE_URL").server} (${environment}).`);
}

try {
  main();
} catch (error) {
  fail(error);
}
