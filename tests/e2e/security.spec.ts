import { expect, test } from "@playwright/test";

const PAGES = ["/", "/journey", "/goals", "/content", "/money", "/health", "/reset", "/calendar", "/year", "/vision", "/settings", "/account", "/admin", "/privacy", "/login", "/no-such-page"];

test("no page breaks its own content security policy", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && !m.text().includes("404") && problems.push(`${page.url()} ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  for (const path of PAGES) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"], path).toContain("'nonce-");
    await page.waitForLoadState("load");
  }
  await page.goto("/");
  await page.getByRole("combobox", { name: "When" }).click();
  await page.getByRole("option", { name: "Tomorrow" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(problems).toEqual([]);
});

test("nothing is served without a session", async ({ request, baseURL }) => {
  const signedOut = { headers: { cookie: "" }, maxRedirects: 0 };
  for (const path of PAGES.filter((p) => !["/login", "/privacy"].includes(p)).concat("/welcome", "/export")) {
    expect((await request.fetch(baseURL + path, signedOut)).status(), path).toBe(307);
    expect((await request.fetch(baseURL + path, { ...signedOut, headers: { cookie: "", rsc: "1", "next-action": "x" }, method: "POST" })).status()).toBe(307);
  }
});
