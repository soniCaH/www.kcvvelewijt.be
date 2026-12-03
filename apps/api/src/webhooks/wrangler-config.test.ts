import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPECTED_INDEX_BY_DATASET } from "../search/dataset-index-guard";

// ─── A deliberately tiny, scoped TOML reader ───────────────────────────────
//
// Not a general TOML parser — apps/api has no TOML dependency, and this
// issue adds none (#2833). It only understands what wrangler.toml actually
// contains: flat `key = "value"` lines grouped under `[section]` /
// `[[section]]` headers. That is enough to answer the one question this
// test exists to ask.

const parseSections = (source: string): Record<string, string[]> => {
  const sections: Record<string, string[]> = {};
  source
    .split("\n")
    .map((rawLine) => rawLine.trim())
    .reduce<string | null>((current, line) => {
      const header = /^(\[\[?[^\]]+\]\]?)$/.exec(line)?.[1];
      if (header) {
        sections[header] ??= [];
        return header;
      }
      if (current && line && !line.startsWith("#")) {
        sections[current]!.push(line);
      }
      return current;
    }, null);
  return sections;
};

const readStringVar = (lines: string[], key: string): string | undefined => {
  for (const line of lines) {
    const match = new RegExp(`^${key}\\s*=\\s*"([^"]*)"`).exec(line);
    if (match) return match[1];
  }
  return undefined;
};

// ─── The invariant the runtime guard cannot check itself ───────────────────
//
// datasetIndexMismatch (search/dataset-index-guard.ts) compares
// SANITY_DATASET against SEARCH_INDEX_NAME — two vars that live in the same
// wrangler.toml block, so a wrangler.toml edit that changes the vectorize
// binding's real `index_name` without also updating SEARCH_INDEX_NAME would
// pass that check cleanly while the worker silently wrote to the wrong
// index. Wrangler never exposes a binding's actual target to the worker at
// runtime, so a test reading wrangler.toml directly is the only place left
// to catch that drift (#2833 review finding 4).

describe("wrangler.toml keeps each environment's vectorize binding, SEARCH_INDEX_NAME, and dataset in lock-step", () => {
  const source = readFileSync(
    join(__dirname, "..", "..", "wrangler.toml"),
    "utf-8",
  );
  const sections = parseSections(source);

  const environments = [
    {
      label: "production",
      varsHeader: "[vars]",
      vectorizeHeader: "[[vectorize]]",
    },
    {
      label: "staging",
      varsHeader: "[env.staging.vars]",
      vectorizeHeader: "[[env.staging.vectorize]]",
    },
  ];

  for (const { label, varsHeader, vectorizeHeader } of environments) {
    it(`${label}: index_name, SEARCH_INDEX_NAME, and EXPECTED_INDEX_BY_DATASET all agree`, () => {
      const varsLines = sections[varsHeader];
      const vectorizeLines = sections[vectorizeHeader];
      expect(varsLines, `wrangler.toml is missing ${varsHeader}`).toBeDefined();
      expect(
        vectorizeLines,
        `wrangler.toml is missing ${vectorizeHeader}`,
      ).toBeDefined();

      const dataset = readStringVar(varsLines!, "SANITY_DATASET");
      const searchIndexName = readStringVar(varsLines!, "SEARCH_INDEX_NAME");
      const indexName = readStringVar(vectorizeLines!, "index_name");

      expect(dataset, `${varsHeader} is missing SANITY_DATASET`).toBeDefined();
      const expected = EXPECTED_INDEX_BY_DATASET[dataset!];
      expect(
        expected,
        `EXPECTED_INDEX_BY_DATASET has no entry for dataset "${dataset}"`,
      ).toBeDefined();

      expect(indexName).toBe(expected);
      expect(searchIndexName).toBe(expected);
    });
  }
});

// ─── #3468: the /search rate limits and ceilings exist in both envs ───────

describe("wrangler.toml declares the #3468 ceilings in production and staging", () => {
  const source = readFileSync(
    join(__dirname, "..", "..", "wrangler.toml"),
    "utf-8",
  );
  const sections = parseSections(source);

  /** `[[ratelimits]]` blocks share one header, so their lines arrive in order. */
  const limiters = (header: string) => {
    const lines = sections[header] ?? [];
    const names = lines.flatMap((l) => /^name = "(\w+)"/.exec(l)?.[1] ?? []);
    const ids = lines.flatMap(
      (l) => /^namespace_id = "(\d+)"/.exec(l)?.[1] ?? [],
    );
    const limits = lines.flatMap((l) =>
      /^simple = \{ limit = (\d+), period = (\d+) \}/.exec(l)
        ? [l.replace(/\s+/g, " ")]
        : [],
    );
    return { names, ids, limits };
  };

  it("both limiters, with the 4 distinct namespace ids", () => {
    const prod = limiters("[[ratelimits]]");
    const staging = limiters("[[env.staging.ratelimits]]");
    const both = ["SEARCH_IP_LIMITER", "SEARCH_GLOBAL_LIMITER"];
    const limits = [
      "simple = { limit = 10, period = 60 }",
      "simple = { limit = 120, period = 60 }",
    ];

    expect(prod).toEqual({ names: both, ids: ["1001", "1002"], limits });
    expect(staging).toEqual({ names: both, ids: ["2001", "2002"], limits });
  });

  // 2 000 PSD calls/day on the club's key; ~400 background overshoot on top of
  // the budget leaves ~10 % free at 1 400 (#3948). Staging shares the key.
  it.each([
    ["[vars]", 1400],
    ["[env.staging.vars]", 850],
  ] as const)(
    "%s sets AI_ANSWER_DAILY_CAP and a PSD budget of at most %i",
    (header, max) => {
      const lines = sections[header]!;
      expect(readStringVar(lines, "AI_ANSWER_DAILY_CAP")).toBe("2000");
      const budget = Number(readStringVar(lines, "PSD_ONDEMAND_DAILY_BUDGET"));
      expect(budget).toBeGreaterThan(0);
      expect(budget).toBeLessThanOrEqual(max);
    },
  );
});
