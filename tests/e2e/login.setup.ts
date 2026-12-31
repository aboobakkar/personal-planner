import { expect, test } from "@playwright/test";
import { continueAs, person, skipWelcome } from "./helpers";

test("sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
  await continueAs(page, person("friend"));
  await skipWelcome(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good .*, Friend$/, { timeout: 15_000 });
  // A new planner has no habits. The other tests expect these.
  for (const habit of ["30 min walking", "10 min reading", "Radio", "Learn something new"]) {
    await page.getByRole("button", { name: "Add habit" }).click();
    await page.getByRole("textbox", { name: "New habit" }).fill(habit);
    await page.getByRole("textbox", { name: "New habit" }).press("Enter");
    await page.getByRole("checkbox", { name: habit }).waitFor();
  }
  await page.context().storageState({ path: "test-results/session.json" });
});
