import { expect, test, type Page } from "@playwright/test";

const points = async (page: Page) => Number((await page.getByText(/^\d+ points$/).innerText()).split(" ")[0]);
const visit = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "All pages" }).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: name === "Reset" ? "Monthly reset" : name })).toBeVisible();
};

test("a tick on Today shows on pages visited before it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const before = await points(page);
  // Visit first, so that the browser holds old copies of these pages.
  await visit(page, "Journey");
  await expect(page.getByText(`${before} points ·`)).toBeVisible();
  await visit(page, "Health");
  const cell = page.getByRole("row", { name: /10 min reading/ }).getByRole("img").last();
  await expect(cell).toHaveAccessibleName(/not done/);
  await page.getByRole("navigation", { name: "All pages" }).getByRole("link", { name: "Today" }).click();

  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByRole("checkbox", { name: "10 min reading" }).click();
  await saved;
  await visit(page, "Journey");
  await expect(page.getByText(`${before + 5} points ·`)).toBeVisible();
  await visit(page, "Health");
  await expect(cell).toHaveAccessibleName(/: done/);
  await page.goBack();
  await expect(page.getByText(`${before + 5} points ·`)).toBeVisible();
  await visit(page, "Reset");
});

test("a change deeper in the app shows after going back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await visit(page, "Calendar");
  await page.getByRole("button", { name: "Add event" }).click();
  await page.getByRole("textbox", { name: "Event" }).fill("Dentist");
  await page.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByRole("heading", { name: "Dentist" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Dentist")).toBeVisible();
});

test("the theme choice survives a reload", async ({ page }) => {
  await page.goto("/goals");
  const choose = async (theme: string) => {
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: `${theme} theme` }).click();
    await saved;
  };
  await choose("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "dark theme" })).toHaveAttribute("aria-pressed", "true");
  await choose("auto"); // the account keeps it, and other tests use the same one
});
