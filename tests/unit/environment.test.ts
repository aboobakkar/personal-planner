import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appEnvironment, checkAddress, checkPair, parseTarget } from "@/db/environment";
import { connectMultiUser } from "@/db/multi-user";
import { productionUrl } from "@/scripts/production";

const PROD = "postgresql://owner:s3cret@ep-live-1.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const PROD_POOLED = PROD.replace("ep-live-1", "ep-live-1-pooler");
const DEV = PROD.replace("ep-live-1", "ep-dev-1");
const allowDev = { NON_PRODUCTION_DB_HOSTS: "ep-dev-1.ap-southeast-1.aws.neon.tech" };

describe("which environment this is", () => {
  const empty = mkdtempSync(path.join(tmpdir(), "planner-"));
  it("is production only for a production deployment on Vercel", () => {
    expect(appEnvironment({ VERCEL: "1", VERCEL_ENV: "production", NODE_ENV: "production" }, empty)).toBe("production");
    expect(appEnvironment({ VERCEL: "1", VERCEL_ENV: "preview", NODE_ENV: "production" }, empty)).toBe("preview");
    expect(appEnvironment({ NODE_ENV: "production" }, empty)).toBe("development");
    expect(appEnvironment({ VERCEL_ENV: "production", NODE_ENV: "production" }, empty)).toBe("development");
    expect(appEnvironment({ VERCEL: "1", VERCEL_ENV: "production", NODE_ENV: "development" }, empty)).toBe("development");
  });
  it("does not believe Vercel variables pulled into a file", () => {
    const pulled = mkdtempSync(path.join(tmpdir(), "planner-"));
    writeFileSync(path.join(pulled, ".env.local"), 'A=1\nVERCEL_ENV="production"\n');
    expect(appEnvironment({ VERCEL: "1", VERCEL_ENV: "production", NODE_ENV: "production" }, pulled)).toBe("development");
  });
});

describe("addresses", () => {
  it("sees through the pooled name", () => {
    expect(parseTarget(PROD_POOLED)).toMatchObject({ server: "ep-live-1.ap-southeast-1.aws.neon.tech", pooled: true, database: "neondb", user: "owner" });
    expect(parseTarget(PROD).pooled).toBe(false);
  });
  it("rejects anything that could lead elsewhere", () => {
    for (const extra of ["&host=ep-live-1", "&HOST=x", "&hostaddr=1.2.3.4", "&port=1", "&options=-c%20a=b", "&user=x"]) {
      expect(() => parseTarget(DEV + extra), extra).toThrow("must not set");
    }
    for (const url of ["postgres:///db", "postgres://h1,h2/db", "postgres://a%2Eb/db", "postgres://host/", "http://host/db", "nonsense"]) {
      expect(() => parseTarget(url), url).toThrow();
    }
  });
  it("never repeats the password in an error", () => {
    for (const url of [PROD + "&host=x", "postgres://u:s3cret@/db", "mysql://u:s3cret@h/db", "postgres://u:s3cret@h:bad/db"]) {
      try {
        parseTarget(url);
        expect.unreachable();
      } catch (error) {
        expect(String(error)).not.toContain("s3cret");
      }
    }
  });
});

describe("access from outside production", () => {
  for (const environment of ["development", "preview"] as const) {
    it(`refuses production from ${environment}, pooled or not`, () => {
      expect(() => checkAddress(PROD, environment, {})).toThrow("not listed");
      expect(() => checkAddress(PROD_POOLED, environment, allowDev)).toThrow("not listed");
      expect(() => checkAddress(PROD, environment, { ...allowDev, NEON_BRANCH: "production" })).toThrow("NEON_BRANCH");
    });
    it(`accepts a listed host from ${environment}`, () => {
      expect(() => checkAddress(DEV, environment, { ...allowDev, NEON_BRANCH: "dev" })).not.toThrow();
      expect(() => checkAddress(DEV.replace("ep-dev-1", "ep-dev-1-pooler"), environment, allowDev)).not.toThrow();
    });
  }
  it("does not let a listed host cover for the Neon production branch", () => {
    expect(() => checkAddress(DEV, "development", { ...allowDev, NEON_BRANCH: "production" })).toThrow("NEON_BRANCH");
  });
  it("refuses when the app's two roles would reach different databases", () => {
    expect(() => checkPair({ PLANNER_DATABASE_URL: DEV, AUTH_DATABASE_URL: PROD })).toThrow("different databases");
    expect(() => checkPair({ PLANNER_DATABASE_URL: PROD, AUTH_DATABASE_URL: PROD.replace("/neondb", "/other") })).toThrow("different databases");
    expect(() => checkPair({ PLANNER_DATABASE_URL: PROD_POOLED, AUTH_DATABASE_URL: PROD })).not.toThrow();
    expect(() => checkPair({ AUTH_DATABASE_URL: PROD })).toThrow("Set both");
  });
});

describe("the earlier app's database", () => {
  it("is not known to any code: only the build check names its settings, to refuse them", () => {
    const files = ["app", "components", "db", "lib", "scripts"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => path.join(dir, file)));
    const code = [...files, "proxy.ts", "next.config.ts"].filter((file) => /\.tsx?$/.test(file));
    expect(code.length).toBeGreaterThan(60);
    const old = /(?<![A-Z_])(DATABASE_URL|APP_PASSWORD|AUTH_SECRET|PLANNER_UNSCOPED_TEST)|db\/schema"|planner_session/;
    expect(code.filter((file) => old.test(readFileSync(file, "utf8")))).toEqual(["scripts/check-db.ts"]);
  });
  it("is never a fallback", async () => {
    await expect(connectMultiUser({ VERCEL: "1", VERCEL_ENV: "production", DATABASE_URL: PROD, DATABASE_URL_UNPOOLED: PROD })).rejects.toThrow("not set");
  });
});

describe("production migrations", () => {
  it("need their own direct address, outside any build", () => {
    expect(() => productionUrl({ DATABASE_URL: PROD, DATABASE_URL_UNPOOLED: PROD })).toThrow("PRODUCTION_MIGRATION_URL");
    expect(() => productionUrl({ PRODUCTION_MIGRATION_URL: PROD_POOLED })).toThrow("direct");
    expect(() => productionUrl({ PRODUCTION_MIGRATION_URL: PROD, CI: "1" })).toThrow("build");
    expect(() => productionUrl({ PRODUCTION_MIGRATION_URL: PROD, VERCEL: "1" })).toThrow("build");
    expect(productionUrl({ PRODUCTION_MIGRATION_URL: PROD })).toBe(PROD);
  });
  it("are not part of any other script", () => {
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
    for (const name of ["dev", "build", "vercel-build", "start", "postinstall", "prebuild", "postbuild"]) {
      expect(scripts[name] ?? "", name).not.toMatch(/setup-db|migrate|label-db|drizzle-kit|db:(setup|migrate|label)/);
    }
  });
});
