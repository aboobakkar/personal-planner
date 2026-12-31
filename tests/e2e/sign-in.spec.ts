import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { continueAs, person, quickAdd, skipWelcome } from "./helpers";

const PLANNER = ["/", "/journey", "/goals", "/content", "/money", "/health", "/reset", "/calendar", "/year", "/vision", "/settings", "/account"];
const COOKIE = "better-auth.session_token";

async function signIn(page: Page, name: string) {
  await page.goto("/login");
  await continueAs(page, person(name));
  await skipWelcome(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^Good .*, ${person(name).name}$`));
}

test("an invited person signs in, stays signed in, and signs out for good", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await signIn(page, "newcomer");
  await expect(page).toHaveURL(/3917\/$/);
  const cookie = (await context.cookies()).find(({ name }) => name === COOKIE)!;
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  await page.goto("/login"); // nothing to do here when signed in
  await expect(page).toHaveURL(/3917\/$/);

  await page.setViewportSize({ width: 1280, height: 900 });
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

test("two people in two browsers see only their own planner", async ({ browser }) => {
  test.slow(); // opens every page, for each of them
  const [ann, bob] = [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()];
  for (const [page, name] of [[ann, "ann"], [bob, "bob"]] as const) {
    await signIn(page, name);
    await quickAdd(page, `${name}-task`);
    await page.goto("/settings");
    await page.getByLabel("Display name").fill(`${name}-name`);
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByRole("button", { name: "Saved ✓" })).toBeVisible();
  }
  await ann.goto("/");
  await ann.getByRole("checkbox", { name: "ann-task" }).click();
  await expect(ann.getByText("Done! +10 points")).toBeVisible();
  await Promise.all(([[ann, "ann", "bob", 10], [bob, "bob", "ann", 0]] as const).map(async ([page, name, other, points]) => {
    for (const path of PLANNER) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.content(), path).not.toContain(`${other}-`);
    }
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`${name}-name`);
    await expect(page.getByRole("checkbox", { name: `${name}-task` })).toBeVisible();
    await expect(page.getByText(`${points} points`, { exact: true })).toBeVisible();
    await page.context().close();
  }));
});

test("settings belong to the account and follow it to another device", async ({ page, browser }) => {
  test.slow();
  await signIn(page, "carol");
  await page.goto("/settings");
  const saved = () => page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
  const choose = async (label: string, option: string) => {
    await page.getByRole("combobox", { name: label }).click();
    const done = saved();
    await page.getByRole("option", { name: option, exact: true }).click();
    await done;
    await expect(page.getByRole("combobox", { name: label })).toHaveText(option);
  };
  const nextYear = String(new Date().getFullYear() + 1);
  await choose("Currency", "CHF · Swiss franc");
  await choose("Time zone", "Pacific/Auckland");
  await choose("Planning year", nextYear);
  await expect(page.getByLabel(`Word for ${nextYear}`)).toHaveValue("Optimistic");
  const themeSaved = saved();
  await page.getByRole("button", { name: "dark theme" }).click();
  await themeSaved;

  // Another device: the same person, nothing stored but the session, and a system that prefers light.
  const { cookies } = await page.context().storageState();
  const other = await browser.newContext({ colorScheme: "light", viewport: { width: 1280, height: 900 }, storageState: { cookies: cookies.filter((c) => c.name === COOKIE), origins: [] } });
  const device = await other.newPage();
  const problems: string[] = [];
  device.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  await device.addInitScript(() => {
    new PerformanceObserver(() => (document.documentElement.dataset.firstPaint = document.documentElement.classList.contains("dark") ? "dark" : "light")).observe({ type: "paint", buffered: true });
  });
  await device.goto("/money");
  await expect(device.locator("html")).toHaveAttribute("data-first-paint", "dark"); // no flash of the light theme
  await expect(device.getByRole("button", { name: "dark theme" })).toHaveAttribute("aria-pressed", "true");
  await expect(device.getByText("CHF 0").first()).toBeVisible();
  await expect(device.getByRole("complementary")).toContainText(nextYear);
  await device.goto("/year");
  await expect(device.getByRole("heading", { level: 1 })).toHaveText(nextYear);
  await device.goto("/settings");
  await expect(device.getByRole("combobox", { name: "Time zone" })).toHaveText("Pacific/Auckland");
  expect(problems).toEqual([]);
  await other.close();
});

test("no page part and no action answers without a session", async ({ request, baseURL }) => {
  const cookie = `${COOKIE}=forged.AAAA`; // passes the quick look in proxy.ts
  for (const path of PLANNER) {
    // What the browser sends to fetch only the innermost part of a page, without the layout around it.
    const segment = path.slice(1);
    const tree = ["", { children: ["(app)", { children: segment ? [segment, { children: ["__PAGE__", {}, null, "refetch"] }] : ["__PAGE__", {}, null, "refetch"] }] }];
    const ask = (url: string) => request.fetch(url, { maxRedirects: 0, headers: { cookie, rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)) } });
    // Next.js first sends the browser to the same page with a cache key.
    const part = await ask((await ask(path)).headers().location);
    expect(`${part.headers().location ?? ""} ${await part.text()}`, path).toContain("/login");
  }
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { exportedName: string }> };
  const actions = Object.entries(manifest.node);
  expect(actions.length).toBeGreaterThan(20);
  for (const [id, { exportedName }] of actions) {
    const answer = await request.post("/", { maxRedirects: 0, headers: { cookie, "next-action": id, origin: baseURL!, "content-type": "text/plain;charset=UTF-8" }, data: "[]" });
    expect(answer.headers()["x-action-redirect"], exportedName).toContain("/login");
  }
});

test("the next person on a shared browser finds nothing, not even with the Back button", async ({ page, request }) => {
  await signIn(page, "dora");
  await page.setViewportSize({ width: 1280, height: 900 });
  await quickAdd(page, "dora-task");
  const links = page.getByRole("navigation", { name: "All pages" });
  await links.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByText("dora-task").first()).toBeVisible();
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  for (const path of ["/", "/calendar"]) expect((await request.get(path, { headers: { cookie } })).headers()["cache-control"], path).toMatch(/no-store/);

  // Signing out loads a new page, which empties the browser's memory of the ones before.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForFunction(() => location.pathname === "/login" && !("sameDocument" in window) && document.readyState === "complete");
  // Notes it if her entries appear even for a moment.
  await page.addInitScript(() => {
    new MutationObserver(() => document.body?.textContent?.includes("dora-") && localStorage.setItem("seen", "dora")).observe(document, { childList: true, subtree: true, characterData: true });
  });
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect(page).toHaveURL(/login/);
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    expect(await page.content()).not.toContain("dora-");
  }
  await signIn(page, "erik");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.content()).not.toContain("dora-");
  const stored = await page.evaluate(async () => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => r.url)))]));
  expect(stored).not.toMatch(/dora|calendar/);
});

test("a new person chooses how to start, and can take the data along and leave", async ({ page, context }) => {
  await page.goto("/login");
  await continueAs(page, person("gina"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, Gina");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBeLessThanOrEqual(0);
  }
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id), colorScheme).toEqual([]);
  }
  await page.getByLabel("What should we call you?").fill("Gigi");
  await page.getByLabel("Your word for the year").fill("Brave");
  await page.getByText("10 min reading").click();
  await page.getByText("Travel", { exact: true }).click();
  await page.getByRole("button", { name: "Start planning" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good .*, Gigi$/);
  await expect(page.getByRole("checkbox", { name: "10 min reading" })).toBeVisible();
  await page.goto("/welcome"); // only once
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good/);

  await page.goto("/account");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download my data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^life-planner-.*\.json$/);
  const data = JSON.parse(readFileSync(await download.path(), "utf8"));
  expect(data).toMatchObject({ account: { email: "gina@example.com" }, planner: { habits: [{ name: "10 min reading" }], preferences: [{ displayName: "Gigi" }] } });

  const remove = page.getByRole("button", { name: "Delete my account" });
  await page.getByLabel("to confirm").fill("someone@example.com");
  await remove.click();
  await expect(page.getByRole("alert").getByText("not the address")).toBeVisible();
  await page.getByLabel("to confirm").fill("gina@example.com");
  await remove.click();
  await expect(page.getByText("has been deleted")).toBeVisible();
  expect((await context.cookies()).filter(({ name }) => name === COOKIE)).toEqual([]);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
});

test("the owner manages people, whom the admin page does not exist for", async ({ browser }) => {
  test.slow();
  const [hugo, boss] = [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()];
  await Promise.all([signIn(hugo, "hugo"), signIn(boss, "boss")]);
  await quickAdd(hugo, "hugo-secret");
  await hugo.goto("/admin");
  await expect(hugo.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  expect(await hugo.content()).not.toMatch(/boss@example|Google address/);
  await hugo.goto("/account");
  await expect(hugo.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await hugo.getByLabel("Your feedback").fill("hugo says hello");
  await hugo.getByRole("button", { name: "Send" }).click();
  await expect(hugo.getByText("It has been sent")).toBeVisible();

  await boss.goto("/admin");
  for (const width of [320, 390, 768, 1280]) {
    await boss.setViewportSize({ width, height: 900 });
    expect(await boss.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBeLessThanOrEqual(0);
  }
  for (const colorScheme of ["light", "dark"] as const) {
    await boss.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect((await new AxeBuilder({ page: boss }).analyze()).violations.map((v) => v.id), colorScheme).toEqual([]);
  }
  expect(await boss.content()).not.toContain("hugo-secret");
  await expect(boss.getByText("hugo says hello")).toBeVisible();
  await boss.getByLabel("Google address to invite").fill("ivy@example.com");
  await boss.getByRole("button", { name: "Invite", exact: true }).click();
  await boss.getByRole("button", { name: "Revoke the invite of ivy@example.com" }).click();
  await expect(boss.getByText("ivy@example.com")).toHaveCount(0);

  const actions = boss.getByRole("group", { name: "Actions for hugo@example.com" });
  boss.on("dialog", (dialog) => dialog.accept());
  await actions.getByRole("button", { name: "Disable" }).click();
  await expect(actions.getByRole("button", { name: "Enable" })).toBeVisible();
  await hugo.goto("/");
  await expect(hugo).toHaveURL(/\/login$/);
  await actions.getByRole("button", { name: "Delete…" }).click();
  await boss.getByLabel("to confirm").fill("hugo@example.com");
  await boss.getByRole("button", { name: "Delete this account" }).click();
  await expect(actions).toHaveCount(0);
});

test("made-up sessions and the old PIN open nothing", async ({ request }) => {
  const old = `planner_session=1893456000.${"a".repeat(64)}`;
  for (const cookie of ["", old, `${COOKIE}=forged.AAAA`, `__Secure-${COOKIE}=forged.AAAA`, `${old}; ${COOKIE}=x`]) {
    for (const path of PLANNER) {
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
  test(`the login page is accessible and fits every width in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const response = await page.goto("/login?error=signup_disabled");
    expect(response?.headers()["content-security-policy"]).toContain("'nonce-");
    await expect(page.getByRole("alert").getByText("by invitation only")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
