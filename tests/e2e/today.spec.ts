import { expect, test } from "@playwright/test";
import { card, quickAdd } from "./helpers";

for (const [width, height, cover] of [
  [390, 844, 64], // the bottom navigation covers this much
  [1440, 900, 0],
]) {
  test(`the priority card needs no scrolling at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const box = (await card(page, "Today's priority").boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(height - cover);
  });
}

test("tasks can be moved, finished, deleted and brought back", async ({ page }) => {
  await page.goto("/");
  const todos = card(page, "To-dos");
  await quickAdd(page, "Post letter");
  await page.getByRole("button", { name: "Reschedule Post letter" }).click();
  await todos.getByRole("button", { name: "Tomorrow" }).click();
  await expect(todos.getByText("tomorrow", { exact: true })).toBeVisible();

  await todos.getByRole("checkbox", { name: "Post letter" }).click();
  await expect(page.getByText("Done! +10 points")).toBeVisible();
  await expect(todos.getByRole("heading", { name: "Completed" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(todos.getByRole("checkbox", { name: "Post letter" })).not.toBeChecked();

  await page.getByRole("button", { name: "Delete Post letter" }).click();
  await expect(todos.getByRole("checkbox", { name: "Post letter" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(todos.getByRole("checkbox", { name: "Post letter" })).toBeVisible();
});

test("completed tasks can be hidden, and stay hidden", async ({ page }) => {
  await page.goto("/");
  await quickAdd(page, "Tidy desk");
  await page.getByRole("checkbox", { name: "Tidy desk" }).click();
  await expect(page.getByText("Done! +10 points")).toBeVisible();
  const toggle = async (name: RegExp) => {
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name }).click();
    await saved;
  };
  await toggle(/Hide completed/);
  await expect(page.getByRole("checkbox", { name: "Tidy desk" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /Show completed/ })).toBeVisible();
  await toggle(/Show completed/); // the account keeps the choice, and other tests use the same one
  await expect(page.getByRole("checkbox", { name: "Tidy desk" })).toBeVisible();
});

test("N starts a new task, but not while typing", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" }); // the shortcut needs the page's scripts
  await page.keyboard.press("n");
  await expect(page.getByLabel("Task title")).toBeFocused();
  await expect(page.getByLabel("Task title")).toHaveValue("");
  await page.getByRole("textbox", { name: "Today's priority" }).pressSequentially("nn");
  await expect(page.getByRole("textbox", { name: "Today's priority" })).toHaveValue("nn");
});
