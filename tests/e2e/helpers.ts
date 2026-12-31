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

type Profile = { sub: string; email: string; name: string; email_verified?: boolean };

/** Plays the person choosing an account on Google's page. Without a profile, they press Cancel. Google itself is never contacted. */
export async function continueAs(page: Page, profile: Profile | null) {
  await page.route("https://accounts.google.com/**", (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = new URL(asked.get("redirect_uri")!);
    back.searchParams.set("state", asked.get("state")!);
    if (profile) back.searchParams.set("code", Buffer.from(JSON.stringify(profile)).toString("base64url"));
    else back.searchParams.set("error", "access_denied");
    return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
  });
  await page.getByRole("button", { name: "Sign in with Google" }).click();
}
export const person = (name: string): Profile => ({ sub: `google-${name}`, email: `${name}@example.com`, name: name[0].toUpperCase() + name.slice(1) });
