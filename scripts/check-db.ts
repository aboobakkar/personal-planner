/**
 * Checks the settings without connecting. Runs before `npm run dev` and before every build on Vercel,
 * so that a preview holding production settings fails here instead of going live.
 */
import { loadEnvConfig } from "@next/env";
import { appEnvironment, checkAddress, checkPair, DatabaseSafetyError, parseTarget } from "../db/environment";
import { readAuthSettings } from "../lib/auth-settings";
import { fail } from "./prompt";

/** The earlier single-user app used these. This app never reads them, and its deployments should not even hold that password. */
const OLD_SETTINGS = ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "APP_PASSWORD"];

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
  const old = OLD_SETTINGS.filter((name) => env[name]);
  if (onVercel && old.length > 0) throw new DatabaseSafetyError(`Remove ${old.join(", ")} from Vercel. They belong to the earlier single-user app and its database.`);

  checkPair(env);
  const url = env.PLANNER_DATABASE_URL;
  if (!url && environment === "production") throw new DatabaseSafetyError("PLANNER_DATABASE_URL and AUTH_DATABASE_URL are not set for Production in Vercel.");
  if (url) checkAddress(url, environment);
  try {
    readAuthSettings(env);
  } catch (error) {
    if (environment === "production") throw error;
    console.log(`Sign-in will not work yet: ${(error as Error).message} See "Google sign-in" in README.md.`);
  }
  if (url) console.log(`Database: ${parseTarget(url).server} (${environment}).`);
  else console.log(onVercel ? "Database: none set for this environment." : "Database: embedded (.data/multi-user).");
}

try {
  main();
} catch (error) {
  fail(error);
}
