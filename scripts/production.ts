import { DatabaseSafetyError, parseTarget } from "../db/environment";

/**
 * The production address for migrations, which has its own variable and is given for one command only.
 * It is never read from an .env file: these scripts do not load any.
 */
export function productionUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL || env.CI) throw new DatabaseSafetyError("Production migrations never run in a build. Run this on your own machine.");
  const url = env.PRODUCTION_MIGRATION_URL;
  if (!url) throw new DatabaseSafetyError("Set PRODUCTION_MIGRATION_URL for this one command. See \"Production migrations\" in README.md.");
  if (parseTarget(url, "PRODUCTION_MIGRATION_URL").pooled) throw new DatabaseSafetyError("PRODUCTION_MIGRATION_URL must be the direct address, not the pooled one.");
  return url;
}
