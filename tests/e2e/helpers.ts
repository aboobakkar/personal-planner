import type { Page } from "@playwright/test";

/** A card on the page, by its heading. */
export const card = (page: Page, heading: string) => page.locator("section", { has: page.getByRole("heading", { name: heading, exact: true }) });

export async function quickAdd(page: Page, title: string) {
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("checkbox", { name: title }).waitFor();
}

export async function setPriority(page: Page, title: string) {
  await page.getByRole("textbox", { name: "Today's priority" }).fill(title);
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await page.getByRole("checkbox", { name: title }).waitFor();
}
