import { like } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { request, reset } from "./setup";
import * as schema from "@/db/schema";
import { createToken, DEVICE_COOKIE, SESSION_COOKIE, verifyToken } from "@/lib/session";

const { login, logout } = await import("@/app/actions");
let db: Awaited<ReturnType<typeof reset>>;
beforeEach(async () => {
  vi.useRealTimers();
  db = await reset();
  request.cookies.clear();
});

function attempt(password: string, ip = "10.0.0.1") {
  request.headers.set("x-forwarded-for", ip);
  const data = new FormData();
  data.set("password", password);
  return login({}, data);
}
/** Four wrong tries from each of ten addresses: past the shared limit of 30. */
async function attack() {
  for (let host = 0; host < 10; host++) for (let i = 0; i < 4; i++) await attempt("guess", `203.0.113.${host}`);
}

it("signs in and out", async () => {
  await expect(attempt("test-pin")).rejects.toThrow("REDIRECT /");
  expect(await verifyToken(request.cookies.get(SESSION_COOKIE))).toBe(true);
  await expect(logout()).rejects.toThrow("REDIRECT /login");
  expect(request.cookies.has(SESSION_COOKIE)).toBe(false);
});

it("blocks an address after five wrong tries, even with the right PIN", async () => {
  for (let i = 0; i < 5; i++) expect((await attempt("guess")).error).toContain("not right");
  expect((await attempt("test-pin")).error).toContain("Too many");
});

it("lets a known device in during an attack, but not a new one", async () => {
  await expect(attempt("test-pin")).rejects.toThrow("REDIRECT /");
  request.cookies.delete(SESSION_COOKIE);
  const device = request.cookies.get(DEVICE_COOKIE)!;
  request.cookies.clear();
  await attack();
  expect((await attempt("test-pin", "10.0.0.2")).error).toContain("Too many");
  request.cookies.set(DEVICE_COOKIE, device);
  await expect(attempt("test-pin", "10.0.0.3")).rejects.toThrow("REDIRECT /");
});

it("still limits a known device per address", async () => {
  request.cookies.set(DEVICE_COOKIE, await createToken("device"));
  for (let i = 0; i < 5; i++) await attempt("guess");
  expect((await attempt("test-pin")).error).toContain("Too many");
});

it("never accepts one kind of token as the other", async () => {
  expect(await verifyToken(await createToken("device"), "session")).toBe(false);
  expect(await verifyToken(await createToken("session"), "device")).toBe(false);
  expect(await verifyToken((await createToken()).replace(/^\d/, "9"))).toBe(false);
  expect(await verifyToken("junk")).toBe(false);
});

it("does not clear an attacker's count when the owner signs in, and drops old windows", async () => {
  await attempt("guess", "203.0.113.9");
  await expect(attempt("test-pin")).rejects.toThrow("REDIRECT /");
  const rows = () => db.select().from(schema.settings).where(like(schema.settings.key, "login:%"));
  expect((await rows()).some((r) => r.key.endsWith("203.0.113.9"))).toBe(true);
  vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ["Date"] });
  await attempt("guess", "10.0.0.5");
  expect((await rows()).some((r) => r.key.endsWith("203.0.113.9"))).toBe(false);
});
