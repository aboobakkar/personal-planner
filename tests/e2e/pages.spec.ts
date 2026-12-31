import { expect, test } from "@playwright/test";

const PAGES = ["/", "/journey", "/goals", "/content", "/money", "/health", "/reset", "/calendar", "/year", "/vision", "/settings", "/account", "/privacy"];
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920];

for (const path of PAGES) {
  test(`${path} fits every width`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
