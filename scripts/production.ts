import type { Database } from "../db/connect";
import { DatabaseSafetyError, parseTarget, readBranch } from "../db/environment";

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

/** The branch must be the one named for this command, so that a copied address cannot point the command elsewhere. */
export async function checkBranch(db: Database, host: string) {
  const branch = await readBranch(db);
  const expected = process.env.PRODUCTION_NEON_BRANCH_ID;
  if (!branch && !expected && !host.endsWith(".neon.tech")) return undefined;
  if (!branch) throw new DatabaseSafetyError("This server does not report its Neon branch, so the target cannot be confirmed.");
  if (!expected) throw new DatabaseSafetyError(`Set PRODUCTION_NEON_BRANCH_ID to the production branch id shown in the Neon Console. This server reports ${branch}.`);
  if (branch !== expected) throw new DatabaseSafetyError(`This is Neon branch ${branch}, not ${expected}.`);
  return branch;
}
