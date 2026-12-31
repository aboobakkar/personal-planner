import { expect, test } from "@playwright/test";
import { card, quickAdd, setPriority } from "./helpers";

test("a failed tick goes back and can be retried", async ({ page, context }) => {
  await page.goto("/");
  await quickAdd(page, "Offline task");
  const box = page.getByRole("checkbox", { name: "Offline task" });
  const total = page.getByText(/^\d+ points$/);
  const before = parseInt(await total.innerText());
  await context.setOffline(true);
  await box.click();
  await expect(page.getByRole("alert").getByText("You are offline")).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(card(page, "Quick add")).toBeVisible();

  await context.setOffline(false);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(box).toBeChecked();
  await expect(page.getByText("Done! +10 points")).toBeVisible(); // it has reached the server
  await page.reload();
  await expect(total).toHaveText(`${before + 10} points`);
});

test("a failed add keeps the text", async ({ page, context }) => {
  await page.goto("/");
  await context.setOffline(true);
  await page.getByLabel("Task title").fill("Do not lose me");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert").getByText("You are offline")).toBeVisible();
  await expect(page.getByLabel("Task title")).toHaveValue("Do not lose me");
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
});

test("an ended session leads to the login page", async ({ page, context }) => {
  await page.goto("/");
  await context.clearCookies({ name: "better-auth.session_token" });
  await page.getByRole("checkbox", { name: "Radio" }).click();
  await expect(page).toHaveURL(/login/);
});

test("a new priority replaces a finished one on the card", async ({ page }) => {
  await page.goto("/");
  const priority = card(page, "Today's priority");
  await setPriority(page, "First");
  await priority.getByRole("checkbox", { name: "First" }).click();
  await setPriority(page, "Second");
  await expect(priority.getByRole("checkbox")).toHaveCount(1);
  await expect(priority.getByRole("checkbox", { name: "Second" })).toBeVisible();
});

test("an open page moves to the new day by itself", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  let refreshes = 0;
  page.on("request", (r) => void (r.headers()["rsc"] && new URL(r.url()).pathname === "/" && refreshes++));
  await page.clock.fastForward("02:00");
  expect(refreshes).toBe(0);
  await page.clock.fastForward("24:00:00");
  await expect.poll(() => refreshes).toBe(1);
});
