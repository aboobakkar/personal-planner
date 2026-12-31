import { expect, test } from "@playwright/test";

test("sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("PIN or password").fill("wrong");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("That PIN is not right.")).toBeVisible();
  await page.getByLabel("PIN or password").fill("test-pin");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Good");
  await page.context().storageState({ path: "test-results/session.json" });
});
