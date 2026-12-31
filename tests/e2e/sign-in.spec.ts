import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { continueAs, person } from "./helpers";

/** Runs against the app as this branch really is: sign-in works, and the planner is closed. */
const PLANNER = ["/", "/journey", "/goals", "/content", "/money", "/health", "/reset", "/calendar", "/year", "/vision", "/settings"];
const COOKIE = "better-auth.session_token";

async function signIn(page: Page, name = "friend") {
  await page.goto("/login");
  await continueAs(page, person(name));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Welcome, ${person(name).name}`);
}

test("an invited person signs in, stays signed in, and signs out for good", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await signIn(page);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText("friend@example.com")).toBeVisible();
  const cookie = (await context.cookies()).find(({ name }) => name === COOKIE)!;
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  await page.goto("/login"); // nothing to do here when signed in
  await expect(page).toHaveURL(/\/welcome$/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).filter(({ name }) => name === COOKIE)).toEqual([]);
  await context.addCookies([cookie]); // a copy kept from before
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  expect(problems).toEqual([]);
});

test("a stranger and an unverified address get the same answer, and a cancelled sign-in another", async ({ page, context }) => {
  for (const profile of [person("stranger"), { ...person("leaver"), email_verified: false }]) {
    await page.goto("/login");
    await continueAs(page, profile);
    await expect(page.getByRole("alert").getByText("by invitation only")).toBeVisible();
    await page.unrouteAll();
  }
  await page.goto("/login");
  await continueAs(page, null);
  await expect(page.getByRole("alert").getByText("Sign-in was cancelled.")).toBeVisible();
  expect((await context.cookies()).filter(({ name }) => name === COOKIE)).toEqual([]);
});

test("every planner page is closed, also without its layout", async ({ page }) => {
  await signIn(page);
  for (const path of PLANNER) {
    expect((await page.request.fetch(path, { maxRedirects: 0 })).headers().location, path).toBe("/welcome");
    // What the browser sends to fetch only the innermost part of a page it already has.
    const segment = path.slice(1);
    const tree = ["", { children: ["(app)", { children: segment ? [segment, { children: ["__PAGE__", {}, null, "refetch"] }] : ["__PAGE__", {}, null, "refetch"] }] }];
    const ask = (url: string) => page.request.fetch(url, { maxRedirects: 0, headers: { rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)) } });
    // Next.js first sends the browser to the same page with a cache key.
    const part = await ask((await ask(path)).headers().location);
    expect(`${part.headers().location ?? ""} ${await part.text()}`, path).toContain("/welcome");
  }
});

test("every server action is closed, and sign-out is the only other one", async ({ page, request, baseURL }) => {
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { filename: string; exportedName: string }> };
  const actions = Object.entries(manifest.node);
  const planner = actions.filter(([, action]) => action.filename === "app/actions.ts");
  expect(actions.filter((action) => !planner.includes(action)).map(([, { exportedName }]) => exportedName)).toEqual(["logout"]);
  expect(planner.length).toBeGreaterThan(20);
  await signIn(page);
  const call = (from: typeof request, id: string, cookie?: string) =>
    from.post("/", { maxRedirects: 0, headers: { "next-action": id, origin: baseURL!, "content-type": "text/plain;charset=UTF-8", ...(cookie && { cookie }) }, data: "[]" });
  for (const [id, { exportedName }] of planner) {
    expect((await call(page.request, id)).headers()["x-action-redirect"], exportedName).toContain("/welcome");
    expect((await call(request, id, `${COOKIE}=forged.AAAA`)).headers()["x-action-redirect"], exportedName).toContain("/login");
  }
});

test("made-up sessions and the old PIN open nothing", async ({ request }) => {
  const old = `planner_session=1893456000.${"a".repeat(64)}`;
  for (const cookie of ["", old, `${COOKIE}=forged.AAAA`, `__Secure-${COOKIE}=forged.AAAA`, `${old}; ${COOKIE}=x`]) {
    for (const path of [...PLANNER, "/welcome"]) {
      const response = await request.get(path, { maxRedirects: 0, headers: { cookie } });
      expect([response.status(), response.headers().location], `${path} ${cookie}`).toEqual([307, "/login"]);
    }
  }
});

test("only the three sign-in addresses exist", async ({ request }) => {
  for (const path of ["get-session", "ok", "error", "list-sessions", "callback/github"]) expect((await request.get(`/api/auth/${path}`)).status(), path).toBe(404);
  for (const path of ["sign-up/email", "sign-in/email", "update-user", "delete-user"]) expect((await request.post(`/api/auth/${path}`, { data: {} })).status(), path).toBe(404);
  const elsewhere = await request.post("/api/auth/sign-in/social", { headers: { origin: "https://evil.example" }, data: { provider: "google", callbackURL: "https://evil.example" } });
  expect(elsewhere.status()).toBe(403);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`login and welcome are accessible and fit every width in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const check = async (name: string) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `test-results/${name}-${colorScheme}.png` });
    };
    const response = await page.goto("/login?error=signup_disabled");
    expect(response?.headers()["content-security-policy"]).toContain("'nonce-");
    await expect(page.getByRole("alert").getByText("by invitation only")).toBeVisible();
    await check("login");
    await signIn(page, "page");
    await check("welcome");
  });
}
