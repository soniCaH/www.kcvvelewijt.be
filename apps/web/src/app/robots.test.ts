import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { Schema as S } from "effect";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Safe despite the env mutation below: `robots()` reads
// `process.env.VERCEL_ENV` inside its body at call time, so nothing is captured
// when the module is evaluated and there is nothing to re-evaluate. (The
// previous in-body `await import()` bought nothing either — no
// `vi.resetModules()`, so it returned the same cached module every time.)
import robots from "./robots";

const VercelJson = S.fromJsonString(
  S.Struct({
    routes: S.Array(
      S.Struct({
        src: S.String,
        has: S.optional(S.Array(S.Struct({ key: S.String, value: S.String }))),
        mitigate: S.optional(S.Struct({ action: S.String })),
      }),
    ),
  }),
);

describe("robots.ts", () => {
  const saved: { value?: string } = {};

  beforeEach(() => {
    saved.value = process.env.VERCEL_ENV;
  });

  afterEach(() => {
    if (saved.value !== undefined) {
      process.env.VERCEL_ENV = saved.value;
    } else {
      delete process.env.VERCEL_ENV;
    }
  });

  it("allows the site and disallows the opponent pages in production", () => {
    process.env.VERCEL_ENV = "production";
    const result = robots();

    expect(result).toEqual({
      rules: [
        {
          userAgent: "*",
          allow: ["/", "/llms.txt"],
          disallow: ["/tegenstander/"],
        },
        {
          userAgent: "meta-externalagent",
          disallow: ["/wedstrijd/", "/tegenstander/", "/ploegen/"],
        },
        {
          userAgent: "meta-webindexer",
          disallow: ["/wedstrijd/", "/tegenstander/", "/ploegen/"],
        },
      ],
      sitemap: "https://www.kcvvelewijt.be/sitemap.xml",
    });
  });

  it("disallows crawl in non-production environments", () => {
    process.env.VERCEL_ENV = "preview";
    const result = robots();

    expect(result).toEqual({
      rules: { userAgent: "*", disallow: "/" },
      sitemap: "https://www.kcvvelewijt.be/sitemap.xml",
    });
  });

  it("explicitly allows /llms.txt in production", () => {
    process.env.VERCEL_ENV = "production";
    const result = robots();
    const rules = result.rules as { allow: string[] }[];

    expect(rules[0].allow).toContain("/llms.txt");
  });

  describe("vercel.json Meta deny rule", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    // #3949: vercel.json blocks the Meta crawlers (the block), robots.txt names
    // them (the signal). Both must list the same agents and prefixes.
    it("lists the same agents and prefixes as the vercel.json deny rule", () => {
      vi.stubEnv("VERCEL_ENV", "production");
      const config = S.decodeUnknownSync(VercelJson)(
        readFileSync(resolve(__dirname, "../../vercel.json"), "utf8"),
      );
      const denies = config.routes.filter((r) => r.mitigate?.action === "deny");
      // On purpose: a second deny rule must be added to this test deliberately.
      expect(denies).toHaveLength(1);

      // src `/(a|b)/(.+)` -> prefixes `/a/`, `/b/`; header `.*(x|y).*` -> agents x, y
      const prefixes = /^\/\(([^)]+)\)\/\(\.\+\)$/
        .exec(denies[0].src)?.[1]
        .split("|")
        .map((name) => `/${name}/`);
      const agents = /^\.\*\(([^)]+)\)\.\*$/
        .exec(
          denies[0].has?.find((h) => h.key === "user-agent")?.value ?? "",
        )?.[1]
        .split("|");
      expect(prefixes).toBeDefined();
      expect(agents).toBeDefined();

      const groups = (
        robots().rules as { userAgent: string; disallow: string[] }[]
      ).filter((g) => g.userAgent !== "*");
      expect(groups.map((g) => g.userAgent)).toEqual(agents);
      groups.forEach((g) => expect(g.disallow).toEqual(prefixes));
    });
  });
});
