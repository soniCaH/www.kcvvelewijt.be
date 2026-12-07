/**
 * Pure-logic self-check for the analytics taxonomy (issue #1974, wired into
 * vitest at #2691 review — the previous `scripts/analytics-taxonomy.test.mjs`
 * asserted the same invariants but nothing ever ran it: `scripts/` is not a
 * pnpm workspace, root `test` is `turbo test`, and no `.github/workflows/*.yml`
 * invokes `node --test`, so it had been silently red since #2503 added
 * `banner_`/`nav_`/`footer_` and stayed red through #2622's `inhoud_`.
 */
import { describe, it, expect } from "vitest";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import {
  prefixes,
  params,
  buildTriggerRegex,
} from "../../../../scripts/analytics-taxonomy.mjs";

/**
 * The canonical GTM Custom-Event trigger RegEx. Must stay byte-identical to
 * the live trigger and to `docs/prd/archive/2026/analytics.md` §3. If you change
 * `prefixes`, update this string in the same commit (that is the point of
 * this assertion).
 */
const CANONICAL_TRIGGER_REGEX =
  "responsibility_|search_|organigram_|related_content_|related_article_|" +
  "article_|event_|player_|match_|team_|clubshop_banner_|kalender_|sponsor_|" +
  "banner_|nav_|footer_|jeugd_|hub_|board_|geschiedenis_|ultras_|membership_|" +
  "error_|gallery_|empty_state_|inhoud_|identity_band_|share_|darts_";

describe("analytics-taxonomy", () => {
  it("buildTriggerRegex() equals the canonical string", () => {
    expect(buildTriggerRegex()).toBe(CANONICAL_TRIGGER_REGEX);
  });

  it("every prefix is non-empty, lowercase, and ends with '_'", () => {
    for (const p of prefixes) {
      expect(p, `bad prefix: ${JSON.stringify(p)}`).toMatch(/^[a-z_]+_$/);
    }
  });

  it("prefixes have no duplicates", () => {
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it("params have no duplicate parameterName", () => {
    const names = params.map((p) => p.parameterName);
    const dupes = names.filter((n, i) => names.indexOf(n) !== i);
    expect(dupes, `duplicate param keys: ${dupes.join(", ")}`).toEqual([]);
  });

  it("every param has a parameterName and displayName", () => {
    for (const p of params) {
      expect(
        p.parameterName && p.displayName,
        `incomplete param: ${JSON.stringify(p)}`,
      ).toBeTruthy();
    }
  });

  // The taxonomy params GA4 property 530024143 holds as event-scoped
  // dimensions (Admin API read, #3962); the 48th dimension is
  // `short_link_name`. A drift in either direction is red: a new unflagged
  // param mints a dimension the property may not have a slot for.
  const GA4_REGISTERED_PARAMS = [
    "action",
    "article_id_hashed",
    "article_slug",
    "article_type",
    "card_type",
    "category",
    "channel",
    "contact_type",
    "cta",
    "department",
    "destination",
    "dwell_seconds",
    "error_code",
    "event_date",
    "event_slug",
    "event_type",
    "filter_type",
    "gallery_slug",
    "had_results",
    "has_prior_club",
    "has_subject",
    "has_ticket_url",
    "is_minor",
    "kalender_type",
    "match_id",
    "member_id",
    "node_id",
    "path_id",
    "position",
    "query_length",
    "query_text",
    "related_article_id_hashed",
    "result_title",
    "result_type",
    "results_count",
    "role",
    "source",
    "sponsor_id",
    "subject_kind",
    "tag",
    "target_type",
    "team_slug",
    "tier",
    "video_position",
    "video_provider",
    "video_source",
    "view",
  ];

  // A dimension sent to GA4 outside GTM goes on this list.
  const SERVER_SENT_DIMENSIONS = ["short_link_name"];

  const registeredParams = () =>
    params.filter((p) => p.registered !== false).map((p) => p.parameterName);

  it("registered params plus server-sent dimensions stay within GA4's 50 dimension cap", () => {
    expect(
      registeredParams().length + SERVER_SENT_DIMENSIONS.length,
    ).toBeLessThanOrEqual(50);
  });

  it("the params without registered: false equal the dimensions GA4 holds", () => {
    expect(registeredParams().sort()).toEqual(
      [...GA4_REGISTERED_PARAMS].sort(),
    );
  });
});

// ---------------------------------------------------------------------------
// R49 (every event name starts with a taxonomy prefix) and R160 (a param name
// is snake_case), #3972. Pure checks over text and names, proven on samples,
// then run over `src/`.
// ---------------------------------------------------------------------------

const srcDir = resolve(__dirname, "../../src");

/**
 * What a file sends: the string-literal names of `trackEvent("...")` and of an
 * `eventName="..."` prop (read by `<PageViewTracker>`, `<TrackInView>` and
 * `<EditorialHubAnalytics>`), and whether it also passes a name it cannot read:
 * a `trackEvent` argument or an `eventName` value that is not a plain literal
 * (a variable, a template with `${}`, `"a".toUpperCase()`). A gap: the names
 * `useSponsorAnalytics` hands to its own `send(...)` are not read.
 */
const eventNamesIn = (code: string): { names: string[]; dynamic: boolean } => {
  if (!code.includes("trackEvent") && !code.includes("eventName")) {
    return { names: [], dynamic: false };
  }
  const source = ts.createSourceFile(
    "file.tsx",
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const names: string[] = [];
  const dynamic: boolean[] = [];
  /** A plain literal's text, or `undefined` for any other expression. */
  const literal = (node: ts.Node | undefined): string | undefined => {
    const inner = node && ts.isJsxExpression(node) ? node.expression : node;
    return inner &&
      (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner))
      ? inner.text
      : undefined;
  };
  const read = (value: ts.Node | undefined) => {
    const text = literal(value);
    if (text === undefined) dynamic.push(true);
    else names.push(text);
  };
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText() === "trackEvent"
    ) {
      read(node.arguments[0]);
    }
    if (ts.isJsxAttribute(node) && node.name.getText() === "eventName") {
      read(node.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { names, dynamic: dynamic.length > 0 };
};

const prefixBreaks = (names: string[], known: readonly string[]): string[] =>
  names.filter((n) => !known.some((p) => n.startsWith(p)));

/**
 * R157: the parameter keys a file's `trackEvent(name, { ... })` calls push: the keys of the object literal
 * in the second argument, and of the object literals a spread or a conditional puts in it
 * (`...(x ? { subject_kind } : {})`). The value of a property is not read, so a lookup table written inline
 * for one value is no key. A computed name that is a string literal reads as that string. A gap: a second
 * argument that is not written at the call (`subscribeParams()`, a `params` prop) is not read.
 */
const trackEventParamKeys = (code: string): string[] => {
  if (!code.includes("trackEvent")) return [];
  const source = ts.createSourceFile(
    "file.tsx",
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const keysOf = (node: ts.Node): string[] => {
    if (ts.isParenthesizedExpression(node)) return keysOf(node.expression);
    if (ts.isConditionalExpression(node)) {
      return [...keysOf(node.whenTrue), ...keysOf(node.whenFalse)];
    }
    if (ts.isBinaryExpression(node)) {
      return [...keysOf(node.left), ...keysOf(node.right)];
    }
    if (!ts.isObjectLiteralExpression(node)) return [];
    return node.properties.flatMap((property) => {
      if (ts.isSpreadAssignment(property)) return keysOf(property.expression);
      if (ts.isShorthandPropertyAssignment(property)) {
        return [property.name.text];
      }
      const name = property.name;
      if (!name) return [];
      if (ts.isComputedPropertyName(name)) {
        return ts.isStringLiteralLike(name.expression)
          ? [name.expression.text]
          : [];
      }
      return [name.getText().replace(/^["']|["']$/gu, "")];
    });
  };
  const keys: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText() === "trackEvent" &&
      node.arguments[1]
    ) {
      keys.push(...keysOf(node.arguments[1]));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return keys;
};

/**
 * Files that call `trackEvent` with a name they received: each one forwards
 * the `eventName` a caller wrote as a literal, which the scan above reads. A
 * new file with a dynamic name is red until it is named here, on purpose.
 */
const FORWARDERS_OF_EVENT_NAMES = [
  "components/analytics/PageViewTracker.tsx",
  "components/analytics/TrackInView.tsx",
  "components/editorial/EditorialHubAnalytics/EditorialHubAnalytics.tsx",
  "hooks/useSponsorAnalytics.ts",
];

const SNAKE_CASE = /^[a-z][a-z0-9_]*$/u;

describe("analytics names, on known samples", () => {
  it("R49 reads trackEvent and eventName literals, in every quote, and flags a dynamic name", () => {
    expect(
      eventNamesIn(
        `trackEvent("a_x"); trackEvent('b_x', {}); trackEvent(\`c_x\`);\n<PageViewTracker eventName="d_x" />\n<T eventName={"e_x"} />`,
      ),
    ).toEqual({ names: ["a_x", "b_x", "c_x", "d_x", "e_x"], dynamic: false });
    expect(eventNamesIn("trackEvent(name, params);").dynamic).toBe(true);
    expect(eventNamesIn("trackEvent(`a_${x}`);").dynamic).toBe(true);
    expect(eventNamesIn("trackEvent(...args);").dynamic).toBe(true);
    // The literal has to be the whole argument: the call below sends MATCH_CLICK.
    expect(eventNamesIn('trackEvent("match_click".toUpperCase());')).toEqual({
      names: [],
      dynamic: true,
    });
    expect(eventNamesIn('trackEvent("match_" + kind);').dynamic).toBe(true);
    // A caller that hands a variable to `eventName` is as unreadable as a dynamic trackEvent.
    expect(
      eventNamesIn('const name = "bad";\n<PageViewTracker eventName={name} />'),
    ).toEqual({ names: [], dynamic: true });
    expect(eventNamesIn("<T eventName={`a_${x}`} />").dynamic).toBe(true);
    expect(eventNamesIn("<T eventName={cond ? 'a_x' : 'b_x'} />").dynamic).toBe(
      true,
    );
    // A comment is not a call.
    expect(eventNamesIn('// trackEvent("zzz")\n/* trackEvent(x) */')).toEqual({
      names: [],
      dynamic: false,
    });
  });

  it("R49 reports an event name that does not start with a taxonomy prefix", () => {
    expect(prefixBreaks(["match_card_click", "nav_x"], prefixes)).toEqual([]);
    expect(
      prefixBreaks(
        ["card_click", "matches_x", "Match_x", "x_match_"],
        prefixes,
      ),
    ).toEqual(["card_click", "matches_x", "Match_x", "x_match_"]);
  });

  it("R157 reads every key a trackEvent call pushes, through a spread, and none outside the second argument", () => {
    expect(
      trackEventParamKeys(
        `trackEvent("a_x", { role, "query_text": q, ...(ok ? { tier } : {}) });\ntrackEvent("b_x");\nconst other = { not_a_param: 1 };`,
      ),
    ).toEqual(["role", "query_text", "tier"]);
    // A lookup inside a value is no key; a computed string name is that string.
    expect(
      trackEventParamKeys(
        `trackEvent("a_x", { filter_type: ({ all: "all", teams: "team" })[mode], ["answer_shown"]: false });`,
      ),
    ).toEqual(["filter_type", "answer_shown"]);
    expect(trackEventParamKeys("const a = { role: 1 };")).toEqual([]);
    expect(trackEventParamKeys("trackEvent(name, params);")).toEqual([]);
  });

  it("R157 reports a key the taxonomy does not list", () => {
    const listed = new Set(["role", "query_text"]);
    const unlisted = (keys: string[]) => keys.filter((k) => !listed.has(k));
    expect(unlisted(["role", "query_text"])).toEqual([]);
    expect(unlisted(["role", "answer_shown", "Role"])).toEqual([
      "answer_shown",
      "Role",
    ]);
  });

  it("R160 reports a parameter name that is not snake_case", () => {
    for (const good of ["role", "query_text", "a1", "article_id_hashed"]) {
      expect(SNAKE_CASE.test(good), good).toBe(true);
    }
    for (const bad of [
      "queryText",
      "Role",
      "query-text",
      "_role",
      "1role",
      "role_X",
      "",
      "role ",
    ]) {
      expect(SNAKE_CASE.test(bad), bad).toBe(false);
    }
  });
});

describe("analytics names, on the real source", () => {
  const files = globSync("**/*.{ts,tsx}", { cwd: srcDir })
    .filter((p) => !/\.(?:test|stories|mocks)\.[jt]sx?$/u.test(p))
    .filter((p) => !p.split("/").includes("__tests__"))
    .sort()
    .map((path) => ({
      path,
      ...eventNamesIn(readFileSync(resolve(srcDir, path), "utf8")),
      paramKeys: trackEventParamKeys(
        readFileSync(resolve(srcDir, path), "utf8"),
      ),
    }));

  it("every trackEvent and eventName literal starts with a prefix of the taxonomy (R49)", () => {
    const names = files.flatMap((f) => f.names);
    expect(names.length).toBeGreaterThan(80);
    expect(
      files.flatMap((f) =>
        prefixBreaks(f.names, prefixes).map((n) => `${f.path}: ${n}`),
      ),
    ).toEqual([]);
  });

  it("every parameter key a trackEvent call pushes is listed in the taxonomy params (R157)", () => {
    const listed = new Set(params.map((p) => p.parameterName));
    expect(files.flatMap((f) => f.paramKeys).length).toBeGreaterThan(80);
    expect(
      files.flatMap((f) =>
        f.paramKeys.filter((k) => !listed.has(k)).map((k) => `${f.path}: ${k}`),
      ),
    ).toEqual([]);
  });

  it("only the forwarders call trackEvent with a name they cannot read (R49)", () => {
    expect(files.filter((f) => f.dynamic).map((f) => f.path)).toEqual(
      FORWARDERS_OF_EVENT_NAMES,
    );
  });

  it("every parameterName of the taxonomy is snake_case (R160)", () => {
    expect(params.length).toBeGreaterThan(40);
    expect(
      params.map((p) => p.parameterName).filter((n) => !SNAKE_CASE.test(n)),
    ).toEqual([]);
  });
});
