/**
 * Prose rules about the route tree that a script can hold (#3972: R46, R47,
 * R48, R152, R153, R185, R201, R222; R50 from #4008). Each rule is a pure check over file
 * paths and source text, tested twice: on an inline bad and good sample (the
 * bad one is reported), and on the real `src/app` tree (zero breaks, and the
 * scan read at least one file). Like `isr-route-config.test.ts` beside it, it
 * reads the tree as text.
 *
 * Gaps, one line each: R46 reads the files of the segment and the root layout
 * and document, not the components they render; R201 sees a PSD id when the segment's own param (`[clubId]`) reaches
 * `parsePsdId` through a `params` destructure, aliased or not, or a direct
 * property read, not through a helper that takes `params`; R47 cannot see which Studio pages exist (see `CMS_PAGES`).
 */
import { describe, expect, it } from "vitest";
import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { stripComments } from "../../../test/vr/story-source";

const appDir = resolve(__dirname, "..");
const webDir = resolve(appDir, "../..");
const repoRoot = resolve(webDir, "../..");

// ---------------------------------------------------------------------------
// Shared: the route tree as text.
// ---------------------------------------------------------------------------

const isRouteGroup = (segment: string): boolean => /^\(.+\)$/u.test(segment);
const isDynamic = (segment: string): boolean => /^\[.+\]$/u.test(segment);

/** `(main)/ploegen/[slug]/(detail)/page.tsx` -> `/ploegen/[slug]`. */
const routeOf = (relPath: string): string => {
  const segments = relPath
    .split("/")
    .slice(0, -1)
    .filter((s) => !isRouteGroup(s));
  return `/${segments.join("/")}`;
};

/** Directory segments of `relPath`, route groups kept. */
const dirSegments = (relPath: string): string[] =>
  relPath.split("/").slice(0, -1);

// ---------------------------------------------------------------------------
// R46: no `loading.tsx` or `Suspense` in or above the short-link segment.
// ---------------------------------------------------------------------------

const noLoadingNorSuspenseBreaks = (
  files: { path: string; code: string }[],
): string[] => {
  return files.flatMap(({ path, code }) => {
    if (/(?:^|\/)loading\.[jt]sx?$/u.test(path)) {
      return [`${path}: a loading file streams a 200 for notFound()`];
    }
    return /\bSuspense\b/u.test(stripComments(code))
      ? [`${path}: a Suspense boundary streams a 200 for notFound()`]
      : [];
  });
};

// ---------------------------------------------------------------------------
// R47: every path in `llms.txt` is a live route.
// ---------------------------------------------------------------------------

/**
 * Sanity `page` documents under `/club/[slug]` that `llms.txt` names. The route
 * tree holds only the `[slug]` route, so a name here is a claim about the
 * dataset that no script can check: the entry is on purpose, one per page the
 * file names, and a page that is gone is removed from `llms.txt` and from here.
 */
const CMS_PAGES = [
  "/club/reglementen",
  "/club/praktische-informatie",
  "/club/vrijwilliger",
];

const llmsPaths = (text: string): string[] => {
  return Array.from(
    text.matchAll(/(?<![\w/:.-])(\/[a-z0-9{][A-Za-z0-9{}/.-]*)/gu),
    // A sentence's closing dot or a trailing slash is not part of the path; a file extension is.
    (m) => m[1]!.replace(/[/.]+$/u, ""),
  );
};

const isLiveRoute = (
  path: string,
  routes: string[],
  cmsPages: string[],
): boolean => {
  const parts = path.split("/");
  return routes.some((route) => {
    const routeParts = route.split("/");
    if (routeParts.length !== parts.length) return false;
    return routeParts.every((segment, i) => {
      if (!isDynamic(segment)) return segment === parts[i];
      // A `{placeholder}` stands for the dynamic segment; a real name only
      // does when it is a Studio page the tree cannot show.
      return /^\{[^}]+\}$/u.test(parts[i]!) || cmsPages.includes(path);
    });
  });
};

// ---------------------------------------------------------------------------
// R48: every page route exports `metadata` or `generateMetadata`.
// ---------------------------------------------------------------------------

/**
 * Redirect-only pages: they answer with a redirect or a 404 and never render,
 * so there is no document to describe. Each entry is on purpose.
 */
const NO_METADATA_PAGES = [
  "[shortLink]/page.tsx", // 307 to the target the board set, or the 404
  "player/[slug]/page.tsx", // legacy URL, 308 to /spelers/<psdId>
  "players/[slug]/page.tsx", // legacy URL, same redirect as /player/
  "staff/[slug]/page.tsx", // legacy URL, 308 to /staf/<psdId>
];

const DECLARES_METADATA =
  /^export\s+(?:const|async\s+function|function)\s+(?:metadata|generateMetadata)\b/mu;

/** Names a `export { a, b as c }` list makes visible. */
const exportedNames = (code: string): string[] =>
  Array.from(code.matchAll(/^export\s*\{([^}]*)\}/gmu), (m) =>
    m[1]!.split(",").map((item) => item.trim().split(/\s+/u).at(-1)!),
  ).flat();

const exportsMetadata = (code: string): boolean => {
  const clean = stripComments(code);
  return (
    DECLARES_METADATA.test(clean) ||
    exportedNames(clean).some(
      (n) => n === "metadata" || n === "generateMetadata",
    )
  );
};

// ---------------------------------------------------------------------------
// R152 / R153: route segment names.
// ---------------------------------------------------------------------------

/** Folders under `src/app` that are not a lowercase kebab-case segment, on purpose. */
const NON_KEBAB_SEGMENTS = [
  "api/calendar.ics", // the `.ics` file extension is the URL the calendar apps subscribe to
];

const segmentBreak = (
  dirPath: string,
  allowed: string[] = NON_KEBAB_SEGMENTS,
): string | null => {
  if (allowed.includes(dirPath)) return null;
  const name = dirPath.split("/").at(-1)!;
  const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
  // A dynamic segment names a param, so it is a camelCase identifier.
  const param = /^\[(?:\.{3})?[a-z][a-zA-Z0-9]*\]$/u;
  const inner = isRouteGroup(name) ? name.slice(1, -1) : name;
  const ok = isDynamic(name) ? param.test(name) : kebab.test(inner);
  return ok ? null : `${dirPath}: not a lowercase kebab-case segment`;
};

/** Dynamic segments directly under `app/`, route groups looked through. */
const topLevelDynamicSegments = (dirPaths: string[]): string[] => {
  return dirPaths
    .filter((dir) => {
      const segments = dir.split("/");
      const firstReal = segments.findIndex((s) => !isRouteGroup(s));
      return (
        firstReal !== -1 &&
        isDynamic(segments[firstReal]!) &&
        segments.slice(0, firstReal).every(isRouteGroup) &&
        segments.length === firstReal + 1
      );
    })
    .sort();
};

// ---------------------------------------------------------------------------
// R185: a segment that awaits `searchParams` exports no `revalidate`.
// ---------------------------------------------------------------------------

const exportsRevalidate = (code: string): boolean =>
  /^export\s+const\s+revalidate\b/mu.test(code) ||
  /^export\s*\{[^}]*\brevalidate\b[^}]*\}/mu.test(code);

/** A segment whose page reads `searchParams` is dynamic: its page and its layout export no `revalidate`. */
const searchParamsRevalidateBreaks = (
  files: { path: string; code: string }[],
): string[] => {
  const dirOf = (path: string) => path.split("/").slice(0, -1).join("/");
  const isPage = (path: string) => /(?:^|\/)page\.[jt]sx?$/u.test(path);
  const dynamicDirs = files
    .filter(
      ({ path, code }) =>
        isPage(path) && /\bsearchParams\b/u.test(stripComments(code)),
    )
    .map(({ path }) => dirOf(path));
  return files
    .filter(
      ({ path, code }) =>
        dynamicDirs.includes(dirOf(path)) &&
        exportsRevalidate(stripComments(code)),
    )
    .map(
      ({ path }) =>
        `${path}: its segment awaits searchParams, and this file exports revalidate (inert config)`,
    );
};

// ---------------------------------------------------------------------------
// R201: a page rendered on demand from a PSD id sits under the firewall rule.
// ---------------------------------------------------------------------------

const firewallRegex = (doc: string): RegExp | null => {
  const source = /matches regex\s*→\s*`([^`]+)`/u.exec(doc)?.[1];
  // Inside a Markdown table cell a pipe is written `\|`.
  return source ? new RegExp(source.replace(/\\\|/gu, "|"), "u") : null;
};

/**
 * Whether `parsePsdId` is handed the segment's own param `param`: a destructure of
 * `params` (`const { clubId } = await params`, or aliased `{ clubId: clubIdStr }`), or
 * the property read directly (`(await params).clubId`).
 */
const parsesParam = (code: string, param: string): boolean => {
  if (!code.includes("parsePsdId")) return false;
  const source = ts.createSourceFile(
    "file.tsx",
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const aliases = new Set<string>();
  const args: ts.Expression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isBindingElement(node) && ts.isIdentifier(node.name)) {
      const key = node.propertyName?.getText() ?? node.name.text;
      const declaration = node.parent.parent;
      if (
        key === param &&
        ts.isVariableDeclaration(declaration) &&
        /\bparams\b/u.test(declaration.initializer?.getText() ?? "")
      ) {
        aliases.add(node.name.text);
      }
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.getText() === "parsePsdId" &&
      node.arguments[0]
    ) {
      args.push(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return args.some(
    (arg) =>
      (ts.isIdentifier(arg) && aliases.has(arg.text)) ||
      (ts.isPropertyAccessExpression(arg) && arg.name.text === param) ||
      (ts.isElementAccessExpression(arg) &&
        ts.isStringLiteralLike(arg.argumentExpression) &&
        arg.argumentExpression.text === param),
  );
};

/** Files whose own route param goes through `parsePsdId` must sit under the firewall rule. */
const psdSegmentBreaks = (
  files: { path: string; code: string }[],
  rule: RegExp,
): string[] => {
  return files.flatMap(({ path, code }) => {
    const params = dirSegments(path)
      .filter(isDynamic)
      .map((s) => s.slice(1, -1));
    if (!params.some((param) => parsesParam(code, param))) return [];
    const url = `${routeOf(path)}/`;
    return rule.test(url)
      ? []
      : [
          `${path}: renders from a PSD id, but ${url} is outside the firewall rule`,
        ];
  });
};

// ---------------------------------------------------------------------------
// R222: there is no player index page.
// ---------------------------------------------------------------------------

const PLAYER_INDEX_ROUTES = ["/spelers", "/speler", "/players", "/player"];

const playerIndexBreaks = (routes: string[]): string[] =>
  routes
    .filter((route) => PLAYER_INDEX_ROUTES.includes(route))
    .map(
      (route) =>
        `${route}: a player index page (players are reached through team pages)`,
    );

// ---------------------------------------------------------------------------
// R50: every top-level route is visited by an E2E smoke spec.
// ---------------------------------------------------------------------------

/**
 * Top-level routes no smoke spec visits, on purpose: each one answers a redirect or a 404 and renders
 * no document. A new entry is a deliberate edit with its reason, and the keys are pinned in
 * `scripts/no-smoke-routes.json`, which the ratchet reads: a key that list lacks fails this test, and a
 * key added to the list is red in `pnpm lint:ratchet`.
 */
const NO_SMOKE_ROUTES: Record<string, string> = {
  "/[shortLink]":
    "307 to the target the board set, or the 404 the unknown-route spec visits",
};

/** `/club` for `/club/bestuur`, `/` for the home page: the first segment of a route, route groups looked through. */
const topLevelOf = (route: string): string => `/${route.split("/")[1] ?? ""}`;

/** `/nieuws` for `"/nieuws"` and for `` `/nieuws/${id}` ``; `null` when a substitution can be part of the first segment. */
const firstSegment = (path: ts.Expression | undefined): string | null => {
  if (!path) return null;
  const whole = ts.isStringLiteralLike(path);
  if (!whole && !ts.isTemplateExpression(path)) return null;
  const head = whole ? path.text : path.head.text;
  if (!head.startsWith("/")) return null;
  const [segment, ...rest] = head.slice(1).split("/");
  // A substitution right after the segment (`/${slug}`, `/nieuws${x}`) may extend or be it.
  return whole || rest.length > 0 ? `/${segment}` : null;
};

/**
 * The top-level route each `smokeTest(page, { path })` call in a spec visits, read from the syntax tree:
 * `path` may be any key of the options. A call whose first segment is not written out (`path: \`/${slug}\``,
 * a variable, a loop value) cannot say which route it visits, so it is listed apart: it counts for no
 * route, and a real spec must hold none.
 */
const smokeCalls = (
  specs: string[],
): { smoked: string[]; unresolved: string[] } => {
  const calls = specs.flatMap((spec) => {
    const file = ts.createSourceFile(
      "spec.ts",
      spec,
      ts.ScriptTarget.Latest,
      true,
    );
    const found: { call: string; path: string | null }[] = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "smokeTest"
      ) {
        const options = node.arguments[1];
        const path = ts.isObjectLiteralExpression(options ?? node)
          ? (options as ts.ObjectLiteralExpression).properties.find(
              (p): p is ts.PropertyAssignment =>
                ts.isPropertyAssignment(p) && p.name.getText() === "path",
            )?.initializer
          : undefined;
        found.push({ call: node.getText(file), path: firstSegment(path) });
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
  });
  return {
    smoked: calls.flatMap(({ path }) => (path === null ? [] : [path])),
    unresolved: calls.filter(({ path }) => path === null).map((c) => c.call),
  };
};

const unsmokedRoutes = (
  routes: string[],
  specs: string[],
  allowed: string[] = Object.keys(NO_SMOKE_ROUTES),
): string[] => {
  const smoked = new Set(smokeCalls(specs).smoked);
  return [...new Set(routes.map(topLevelOf))]
    .filter((top) => !smoked.has(top) && !allowed.includes(top))
    .sort();
};

// ===========================================================================

describe("route rules, on known samples", () => {
  it("R46 reports a loading file and a Suspense boundary in the segment, not a comment about one", () => {
    expect(
      noLoadingNorSuspenseBreaks([
        { path: "[shortLink]/loading.tsx", code: "" },
      ]),
    ).toHaveLength(1);
    expect(
      noLoadingNorSuspenseBreaks([{ path: "loading.tsx", code: "" }]),
    ).toHaveLength(1);
    expect(
      noLoadingNorSuspenseBreaks([
        { path: "layout.tsx", code: 'import { Suspense } from "react";' },
      ]),
    ).toHaveLength(1);
    expect(
      noLoadingNorSuspenseBreaks([
        { path: "layout.tsx", code: "const a = <Suspense fallback={null} />;" },
      ]),
    ).toHaveLength(1);
    expect(
      noLoadingNorSuspenseBreaks([
        {
          path: "layout.tsx",
          code: "// no Suspense here\n/* Suspense */ const a = 1;",
        },
        { path: "[shortLink]/page.tsx", code: "export const x = 1;" },
      ]),
    ).toEqual([]);
  });

  it("R47 reports a path that is not a route, a CMS page that is not allow-listed and a stale placeholder", () => {
    const routes = ["/club", "/club/[slug]", "/ploegen/[slug]", "/nieuws"];
    expect(
      llmsPaths("- /club/geschiedenis — Clubgeschiedenis\nhttps://x.be/zoeken"),
    ).toEqual(["/club/geschiedenis"]);
    // The whole pathname, extension included: `/api/calendar.ics` is not `/api/calendar`.
    expect(llmsPaths("subscribe at /api/calendar.ics, or see /club.")).toEqual([
      "/api/calendar.ics",
      "/club",
    ]);
    expect(isLiveRoute("/privacy.html", ["/privacy"], [])).toBe(false);
    expect(isLiveRoute("/api/calendar.ics", ["/api/calendar.ics"], [])).toBe(
      true,
    );
    expect(llmsPaths("- /ploegen/{slug} — a\n- /club/{slug} — b")).toEqual([
      "/ploegen/{slug}",
      "/club/{slug}",
    ]);
    expect(isLiveRoute("/nieuws", routes, [])).toBe(true);
    expect(isLiveRoute("/ploegen/{slug}", routes, [])).toBe(true);
    // The removed route that shipped for months: `[slug]` would swallow it.
    expect(isLiveRoute("/club/organigram", routes, [])).toBe(false);
    expect(isLiveRoute("/club/organigram", routes, CMS_PAGES)).toBe(false);
    expect(isLiveRoute("/club/reglementen", routes, [])).toBe(false);
    expect(isLiveRoute("/club/reglementen", routes, CMS_PAGES)).toBe(true);
    expect(isLiveRoute("/kalender", routes, [])).toBe(false);
    expect(isLiveRoute("/nieuws/{slug}", routes, [])).toBe(false);
  });

  it("R48 reports a page with no metadata export, in every export shape that counts", () => {
    expect(exportsMetadata("export default Page;")).toBe(false);
    expect(
      exportsMetadata("// export const metadata = {}\nexport default P;"),
    ).toBe(false);
    expect(exportsMetadata("const metadata = {};\nexport default P;")).toBe(
      false,
    );
    expect(exportsMetadata("export const metadata: Metadata = {};")).toBe(true);
    expect(
      exportsMetadata("export const generateMetadata = async () => ({});"),
    ).toBe(true);
    expect(exportsMetadata("export async function generateMetadata() {}")).toBe(
      true,
    );
    expect(exportsMetadata('export { generateMetadata } from "./x";')).toBe(
      true,
    );
    expect(
      exportsMetadata("const m = {};\nexport { m as metadata, other };"),
    ).toBe(true);
    expect(
      exportsMetadata("const metadata = {};\nexport { metadata as meta };"),
    ).toBe(false);
  });

  it("R152 reports a route segment that is not lowercase kebab-case", () => {
    for (const bad of [
      "Club",
      "club_info",
      "clubInfo",
      "club/Word-Lid",
      "(Main)",
      "[Slug]",
      "[slug_id]",
      "club/.hidden",
    ]) {
      expect(segmentBreak(bad), bad).not.toBeNull();
    }
    for (const good of [
      "club",
      "word-lid",
      "(main)",
      "(index)",
      "[slug]",
      "[matchId]",
      "club/[slug]",
      "api/calendar.ics",
    ]) {
      expect(segmentBreak(good), good).toBeNull();
    }
    // The `.ics` exception is the allow list's, not a pattern.
    expect(segmentBreak("api/other.ics")).not.toBeNull();
  });

  it("R153 reports a second top-level dynamic segment and none", () => {
    expect(
      topLevelDynamicSegments([
        "[shortLink]",
        "club",
        "club/[slug]",
        "(main)/club",
      ]),
    ).toEqual(["[shortLink]"]);
    expect(topLevelDynamicSegments(["[shortLink]", "[other]"])).toEqual([
      "[other]",
      "[shortLink]",
    ]);
    expect(topLevelDynamicSegments(["(main)/[other]", "[shortLink]"])).toEqual([
      "(main)/[other]",
      "[shortLink]",
    ]);
    expect(topLevelDynamicSegments(["club", "(main)/club/[slug]"])).toEqual([]);
  });

  it("R185 reports a page or layout of a searchParams segment that exports revalidate, in both export shapes", () => {
    const page = (code: string) => ({
      path: "(main)/x/page.tsx",
      code: `const P = async ({ searchParams }) => null;\n${code}`,
    });
    expect(
      searchParamsRevalidateBreaks([page("export const revalidate = 900;")]),
    ).toHaveLength(1);
    expect(
      searchParamsRevalidateBreaks([
        page("const revalidate = 1;\nexport { revalidate };"),
      ]),
    ).toHaveLength(1);
    expect(searchParamsRevalidateBreaks([page("")])).toEqual([]);
    // The layout of the same segment is just as inert.
    const layout = (dir: string) => ({
      path: `${dir}/layout.tsx`,
      code: "export const revalidate = 900;",
    });
    expect(
      searchParamsRevalidateBreaks([page(""), layout("(main)/x")]),
    ).toEqual([
      "(main)/x/layout.tsx: its segment awaits searchParams, and this file exports revalidate (inert config)",
    ]);
    // Another segment's layout, and a page that does not read searchParams, are fine.
    expect(
      searchParamsRevalidateBreaks([page(""), layout("(main)/y")]),
    ).toEqual([]);
    expect(
      searchParamsRevalidateBreaks([
        {
          path: "(main)/x/page.tsx",
          code: "export const revalidate = 900;",
        },
      ]),
    ).toEqual([]);
    // Only a comment names it.
    expect(
      searchParamsRevalidateBreaks([
        {
          path: "(main)/x/page.tsx",
          code: "// searchParams\nexport const revalidate = 900;",
        },
      ]),
    ).toEqual([]);
  });

  it("R201 reports a PSD-id page outside the path the firewall rule matches", () => {
    const rule = firewallRegex(
      "| If | Request Path → matches regex → `^/(tegenstander\\|wedstrijd)/` |",
    )!;
    expect(rule.test("/wedstrijd/")).toBe(true);
    expect(rule.test("/spelers/")).toBe(false);
    const forms = [
      "const { clubId: clubIdStr } = await params;\nconst id = parsePsdId(clubIdStr);",
      "const { clubId } = await params;\nconst id = parsePsdId(clubId);",
      "const { clubId: other } = await params;\nconst id = parsePsdId(other);",
      "const id = parsePsdId((await params).clubId);",
      "const id = parsePsdId(params.clubId);",
      'const id = parsePsdId((await params)["clubId"]);',
    ];
    // Every way the segment's param reaches `parsePsdId` is seen: outside the firewall path it is a break,
    // under it it is fine.
    for (const code of forms) {
      expect(
        psdSegmentBreaks(
          [{ path: "(main)/ploegen/[clubId]/page.tsx", code }],
          rule,
        ),
        code,
      ).toHaveLength(1);
      expect(
        psdSegmentBreaks(
          [{ path: "(main)/tegenstander/[clubId]/page.tsx", code }],
          rule,
        ),
        code,
      ).toEqual([]);
    }
    expect(
      psdSegmentBreaks(
        [
          {
            path: "(main)/nieuws/[matchId]/page.tsx",
            code: "const { matchId } = await params;\nparsePsdId(matchId);",
          },
        ],
        rule,
      ),
    ).toHaveLength(1);
    // A team's stored id, a local of the same name that is not the param, or a name read from elsewhere, is not an on-demand render.
    for (const code of [
      "parsePsdId(team.psdId)",
      "const { clubId } = team;\nparsePsdId(clubId);",
      "parsePsdId(clubIdStr)",
      "// parsePsdId(params.clubId)\nconst a = 1;",
    ]) {
      expect(
        psdSegmentBreaks(
          [{ path: "(main)/ploegen/[clubId]/page.tsx", code }],
          rule,
        ),
        code,
      ).toEqual([]);
    }
    expect(firewallRegex("no rule here")).toBeNull();
  });

  it("R50 reports a top-level route no smoke spec visits, in every call shape", () => {
    const routes = [
      "/",
      "/darts",
      "/club/[slug]",
      "/club/bestuur",
      "/nieuws/[slug]",
    ];
    expect(unsmokedRoutes(routes, [], [])).toEqual([
      "/",
      "/club",
      "/darts",
      "/nieuws",
    ]);
    const specs = [
      'await smokeTest(page, { path: "/" });',
      'await smokeTest(page, { path: "/darts" });',
      "await smokeTest(page, {\n  path: `/club/${slug}`,\n});",
      "await smokeTest(page, { path: `/nieuws/${FIXTURES.slug}` });",
    ];
    expect(unsmokedRoutes(routes, specs, [])).toEqual([]);
    // `path` is not the first key.
    expect(
      unsmokedRoutes(
        ["/darts"],
        ['await smokeTest(page, { expectedStatus: 404, path: "/darts" });'],
        [],
      ),
    ).toEqual([]);
    // A call in a comment, a plain `goto` and a `path` that is not a smoke call do not count.
    expect(
      unsmokedRoutes(
        ["/darts"],
        [
          '// await smokeTest(page, { path: "/darts" });',
          'await gotoBounded(page, "/darts");',
          'await other(page, { path: "/darts" });',
        ],
        [],
      ),
    ).toEqual(["/darts"]);
    // An allowed route is not reported.
    expect(unsmokedRoutes(["/player/[slug]"], [], ["/player"])).toEqual([]);
  });

  it("R50 does not read a dynamic first segment as the home page, nor a variable as a route", () => {
    // `/${slug}` is cut to `/` by a naive read, which would count as the home page.
    const dynamic = "await smokeTest(page, { path: `/${slug}` });";
    expect(smokeCalls([dynamic])).toEqual({
      smoked: [],
      unresolved: [dynamic.replace(/^await /u, "").replace(/;$/u, "")],
    });
    expect(unsmokedRoutes(["/"], [dynamic], [])).toEqual(["/"]);
    // A segment glued to a substitution, a variable and a loop value name no route either.
    for (const call of [
      "smokeTest(page, { path: `/nieuws${suffix}` })",
      "smokeTest(page, { path: route })",
      "paths.forEach((p) => smokeTest(page, { path: p }))",
      "smokeTest(page, options)",
    ]) {
      expect(smokeCalls([`${call};`]).smoked, call).toEqual([]);
      expect(smokeCalls([`${call};`]).unresolved, call).toHaveLength(1);
    }
  });

  it("R222 reports a player index route", () => {
    expect(playerIndexBreaks(["/spelers/[slug]", "/ploegen"])).toEqual([]);
    expect(playerIndexBreaks(["/spelers"])).toHaveLength(1);
    expect(playerIndexBreaks(["/players", "/player"])).toHaveLength(2);
  });
});

describe("route rules, on the real route tree", () => {
  const read = (rel: string): string =>
    readFileSync(resolve(appDir, rel), "utf8");
  // Read once, here: the describe body runs at collection time.
  const notTest = (p: string) => !p.split("/").includes("__tests__");
  const pages = globSync("**/page.{ts,tsx}", { cwd: appDir })
    .filter(notTest)
    .sort();
  const routeFiles = globSync("**/{page,route}.{ts,tsx}", { cwd: appDir })
    .filter(notTest)
    .sort();
  const dirs = [
    ...new Set(
      globSync("**/*", { cwd: appDir })
        .filter(notTest)
        .flatMap((p) => {
          const segments = p.split("/");
          return segments
            .slice(0, -1)
            .map((_, i) => segments.slice(0, i + 1).join("/"));
        }),
    ),
  ].sort();

  it("reads the route tree (a scan of nothing proves nothing)", () => {
    expect(pages.length).toBeGreaterThan(30);
    expect(routeFiles.length).toBeGreaterThan(pages.length);
    expect(dirs).toContain("[shortLink]");
  });

  it("the short-link segment and the root layout have no loading file and no Suspense (R46)", () => {
    const files = [
      ...globSync("{layout,root-document,loading}.{ts,tsx}", { cwd: appDir }),
      ...readdirSync(resolve(appDir, "[shortLink]"))
        .filter((f) => /\.tsx?$/u.test(f))
        .map((f) => `[shortLink]/${f}`),
    ]
      .filter((p) => !/\.test\.[jt]sx?$/u.test(p))
      .map((path) => ({ path, code: read(path) }));
    expect(files.map((f) => f.path)).toEqual(
      expect.arrayContaining([
        "layout.tsx",
        "root-document.tsx",
        "[shortLink]/page.tsx",
      ]),
    );
    expect(noLoadingNorSuspenseBreaks(files)).toEqual([]);
  });

  it("every path in llms.txt is a live route (R47)", () => {
    const paths = llmsPaths(
      readFileSync(resolve(webDir, "public/llms.txt"), "utf8"),
    );
    const routes = routeFiles.map(routeOf);
    expect(paths.length).toBeGreaterThan(20);
    expect(paths.filter((p) => !isLiveRoute(p, routes, CMS_PAGES))).toEqual([]);
    // Each allow-list entry is needed: without it the path is not a route.
    for (const entry of CMS_PAGES) {
      expect(paths, entry).toContain(entry);
      expect(isLiveRoute(entry, routes, []), entry).toBe(false);
    }
  });

  it("every page route exports metadata or generateMetadata (R48)", () => {
    const missing = pages.filter((p) => !exportsMetadata(read(p)));
    expect(missing).toEqual([...NO_METADATA_PAGES].sort());
  });

  it("every route segment is lowercase kebab-case (R152)", () => {
    expect(dirs.map((d) => segmentBreak(d)).filter((b) => b !== null)).toEqual(
      [],
    );
    // The allow-list entry is needed: without it the folder is a break.
    for (const entry of NON_KEBAB_SEGMENTS) {
      expect(dirs).toContain(entry);
      expect(segmentBreak(entry, [])).not.toBeNull();
    }
  });

  it("app/[shortLink] is the only top-level dynamic segment (R153)", () => {
    expect(topLevelDynamicSegments(dirs)).toEqual(["[shortLink]"]);
  });

  it("no page that awaits searchParams exports revalidate, nor its layout (R185)", () => {
    const files = globSync("**/{page,layout}.{ts,tsx}", { cwd: appDir })
      .filter(notTest)
      .map((path) => ({ path, code: read(path) }));
    const readers = files.filter(
      (f) =>
        /^page\.|\/page\./u.test(f.path) &&
        /\bsearchParams\b/u.test(stripComments(f.code)),
    );
    expect(readers.length).toBeGreaterThan(0);
    expect(searchParamsRevalidateBreaks(files)).toEqual([]);
  });

  it("every page rendered from a PSD id sits under the firewall rule (R201)", () => {
    const doc = readFileSync(
      resolve(repoRoot, "docs/agents/vercel-firewall.md"),
      "utf8",
    );
    const rule = firewallRegex(doc);
    expect(rule).not.toBeNull();
    const files = globSync("**/*.{ts,tsx}", { cwd: appDir })
      .filter(
        (p) =>
          !p.split("/").includes("__tests__") && !/\.test\.[jt]sx?$/u.test(p),
      )
      .map((path) => ({ path, code: read(path) }));
    // The scan finds the two segments the doc names, so a pass is not an empty scan.
    const found = files.filter(
      ({ path, code }) => psdSegmentBreaks([{ path, code }], /^$/u).length > 0,
    );
    expect([...new Set(found.map((f) => routeOf(f.path)))].sort()).toEqual([
      "/tegenstander/[clubId]",
      "/wedstrijd/[matchId]",
    ]);
    expect(psdSegmentBreaks(files, rule!)).toEqual([]);
  });

  it("every top-level route is visited by an E2E smoke spec (R50)", () => {
    const specs = globSync("test/e2e/**/*.spec.ts", { cwd: webDir }).map((p) =>
      readFileSync(resolve(webDir, p), "utf8"),
    );
    const routes = pages.map(routeOf);
    const { smoked, unresolved } = smokeCalls(specs);
    expect(smoked.length).toBeGreaterThan(20);
    // A call that names no route leaves the check blind to what it visits.
    expect(unresolved).toEqual([]);
    expect(unsmokedRoutes(routes, specs)).toEqual([]);
    // The exceptions are the ratchet's list, so one cannot be added here alone.
    const pin = JSON.parse(
      readFileSync(resolve(repoRoot, "scripts/no-smoke-routes.json"), "utf8"),
    );
    // The ratchet compares only the groups the merge-base file has, so a second or renamed key would
    // let a route in without a red check.
    expect(Object.keys(pin)).toEqual(["apps/web: no-smoke-route"]);
    const held = Object.values(pin).flat();
    expect(Object.keys(NO_SMOKE_ROUTES).toSorted()).toEqual(held.toSorted());
    // Each exception is needed: without it the route is a break.
    for (const entry of Object.keys(NO_SMOKE_ROUTES)) {
      expect(routes.map(topLevelOf), entry).toContain(entry);
      expect(unsmokedRoutes(routes, specs, []), entry).toContain(entry);
    }
  });

  it("there is no player index page (R222)", () => {
    expect(playerIndexBreaks(routeFiles.map(routeOf))).toEqual([]);
    expect(existsSync(resolve(appDir, "(main)/spelers/[slug]/page.tsx"))).toBe(
      true,
    );
  });
});
