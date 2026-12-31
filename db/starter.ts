import type { OptionGroup } from "@/lib/options";
import { DEFAULT_CATEGORIES } from "@/lib/starters";
import type { Database } from "./connect";
import { plannerOptions, planningYears, preferences } from "./planner-schema";

/** The choices a new account starts with. They are copied, so later changes here or by one user affect nobody else. */
export const STARTER_OPTIONS: Record<OptionGroup, string[]> = {
  goal_area: DEFAULT_CATEGORIES,
  content_platform: ["YouTube", "Instagram", "Blog", "LinkedIn", "Podcast", "Other"],
  content_status: ["Idea", "Drafting", "Ready", "Posted"],
  vision_category: ["Travel", "Home", "Career", "Health", "Family", "Learning", "Money"],
  journal_mood: ["😊 Good", "🤩 Great", "😌 Calm", "😐 Okay", "😔 Low"],
};

type Tx = Pick<Database, "insert">;

/**
 * Gives a new user preferences, a first planning year and the starter choices. Safe to call again: it then does nothing.
 * Must run in a transaction. Starter habits are not added here; people choose them on the welcome page or add their own on Today.
 */
export async function setUpAccount(tx: Tx, userId: string, { year, displayName = "" }: { year: number; displayName?: string }) {
  await tx.insert(planningYears).values({ userId, year }).onConflictDoNothing();
  const created = await tx.insert(preferences).values({ userId, activeYear: year, displayName }).onConflictDoNothing().returning({ userId: preferences.userId });
  if (created.length === 0) return;
  await tx.insert(plannerOptions).values(
    Object.entries(STARTER_OPTIONS).flatMap(([groupKey, labels]) => labels.map((label, i) => ({ userId, groupKey, label, sortOrder: i + 1 }))),
  );
}
