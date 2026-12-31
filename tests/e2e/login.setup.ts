import { expect, test } from "@playwright/test";
import { continueAs, person } from "./helpers";

test("sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
  await continueAs(page, person("friend"));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Good", { timeout: 15_000 }); // the first visit also creates the planner tables
  await page.context().storageState({ path: "test-results/session.json" });
});
