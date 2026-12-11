/**
 * Cross-page consistency guard
 *
 * The spec cut from #2425 decides thirty-four things that repeat across the
 * site's 31 public routes. A decision that lives only in a merged PR is a
 * decision the next route quietly re-invents, so each one that can be checked
 * statically lands here as a rule, and every later ticket sliced from #2556
 * appends to this file rather than starting a guard of its own.
 *
 * Shape, matching the two guards already in this directory: glob the tree,
 * assert one rule per file, and let an empty case list fail the run on its own
 * — vitest rejects an `it.each` with no cases, which is the property that makes
 * a guard trustworthy. A rule that silently matches nothing is worse than no
 * rule, because it reads like coverage.
 *
 * **Boundary:** the glob is `apps/web/src`. The BFF Worker (`apps/api`) is a
 * separate deploy with its own zone literal and its own `toLocale*` call, and
 * nothing here sees them — "site-wide" means this app, not this repo.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2561
 */

import { describe, it, expect } from "vitest";
import { globSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

const srcDir = resolve(__dirname, "../..");

/** Every first-party source file, tests and stories included. */
const sourceFiles = globSync(["**/*.ts", "**/*.tsx"], { cwd: srcDir }).sort();

/**
 * Rules match code, not prose. Every banned pattern here is also the natural
 * way to *explain* the ban, so a docblock saying "replaces the raw
 * `toLocaleDateString`" would otherwise fail the file it documents — and the
 * fix a reader would reach for is deleting the explanation.
 *
 * One ordered alternation, not two passes. String literals come first, so a
 * comment-shaped substring inside one — this repo writes Storybook titles
 * ending in a slash-star wildcard — is consumed as a string before it can open
 * a phantom comment that swallows every declaration up to the next closing
 * delimiter. Literals are then re-emitted **verbatim**, because a rule may need
 * to read one: the zone below *is* a string.
 */
// A single quote opens a literal only after a non-word character: after a
// letter it is an apostrophe in JSX text ("foto's", "zo'n"), and treating it as a
// quote would swallow every className up to the next one.
const STRING_LITERAL =
  /"(?:\\[\s\S]|[^"\\])*"|(?<!\w)'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/;

const COMMENT_OR_STRING = new RegExp(
  `${STRING_LITERAL.source}|\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/`,
  "g",
);

/**
 * This file is the one no rule can read. It states every banned pattern twice —
 * once in prose and once as a regex literal — and a regex literal is quote-dense
 * enough (`["']`) that any tokenizer segments it as a string, which throws the
 * rest of the scan out of step. Excluded explicitly rather than left to luck.
 */
const SELF = "app/__tests__/cross-page-consistency.test.ts";

/** Read and strip once per file — every rule below scans the same tree. */
const code = new Map(
  sourceFiles
    .filter((relPath) => relPath !== SELF)
    .map((relPath) => [
      relPath,
      readFileSync(resolve(srcDir, relPath), "utf8").replace(
        COMMENT_OR_STRING,
        (token) => (token.startsWith("/") ? "" : token),
      ),
    ]),
);

/** Every file a rule may scan — the tree minus this file. */
const scannableSources = sourceFiles.filter((relPath) => relPath !== SELF);

// ---------------------------------------------------------------------------
// Rule 1 (#2430) — dates format through Luxon's `toFormat`, never `toLocale*`
// ---------------------------------------------------------------------------

/**
 * `toLocale*` resolves month and weekday names from whatever ICU data the
 * runtime happens to ship, which differs between Node, the browser and CI — so
 * the same date renders differently depending on where it is rendered, and
 * surfaces as visual-regression drift. `@/lib/utils/dates` states the rule; this
 * holds it site-wide. The shared date module itself
 * complies; the single exemption is named below.
 *
 * `toLocaleDateString` / `toLocaleTimeString` / `Intl.DateTimeFormat` are
 * unambiguously dates. Bare `.toLocaleString(` is not — it is also how a number
 * is formatted — so it counts only in a file that imports Luxon, which is the
 * only way a `DateTime.toLocaleString` call can be reached.
 */
const ALWAYS_BANNED =
  /\.toLocaleDateString\s*\(|\.toLocaleTimeString\s*\(|\bIntl\.DateTimeFormat\b/;
const LUXON_IMPORT = /from\s+["']luxon["']/;
const BARE_TO_LOCALE_STRING = /\.toLocaleString\s*\(/;

/**
 * The one exemption: `PrintDate` formats "today" on the client with
 * `Intl.DateTimeFormat` so `/scheurkalender` does not ship Luxon for a single
 * line. The owner chose Intl there (#3480). It reads the zone from
 * `CLUB_TIMEZONE`, and `PrintDate.test.tsx` pins its output to
 * `formatArticleDate` — but that compares Node's ICU with Node's ICU, so the
 * browser-ICU drift this rule exists for is an accepted residual risk, not a
 * covered one.
 */
const INTL_DATE_EXEMPT = "components/scheurkalender/PrintDate.tsx";

describe("dates format through Luxon `toFormat` (#2430)", () => {
  it.each(scannableSources)(
    "%s — no `toLocale*` date formatting",
    (relPath) => {
      const source = code.get(relPath)!;
      if (relPath !== INTL_DATE_EXEMPT) {
        expect(ALWAYS_BANNED.test(source)).toBe(false);
      }

      if (LUXON_IMPORT.test(source)) {
        expect(BARE_TO_LOCALE_STRING.test(source)).toBe(false);
      }
    },
  );
});

// ---------------------------------------------------------------------------
// Rule 2 (#2430) — the club timezone has one home
// ---------------------------------------------------------------------------

/**
 * A second zone literal is how the site ended up with four date homes and half
 * of them unpinned: each new one looked local and harmless. The zone is
 * `CLUB_TIMEZONE` in `@/lib/utils/club-timezone` (re-exported by
 * `@/lib/utils/dates`), and it is club-scoped rather than
 * event-scoped precisely because the narrow name is why non-event formatters
 * kept assuming it did not apply to them.
 *
 * Scoped to production source: a test or story may legitimately hold the zone
 * as data — `ical.test.ts` asserts the `TZID:` line of rendered iCal output,
 * which is the literal string, not a pin. The exemption for the home itself is
 * applied at this rule's own `it.each`, not baked into `productionSources` —
 * `dates.ts` is the file later rules will most want to check hardest, and it
 * must not inherit a blanket pass it never asked for.
 */
const CLUB_TIMEZONE_HOME = "lib/utils/club-timezone.ts";
const ZONE_LITERAL = /["']Europe\/Brussels["']/;

/** Everything a rule about shipped behaviour should hold — no tests, no stories. */
const productionSources = scannableSources.filter(
  (relPath) => !/\.(test|stories)\.tsx?$/.test(relPath),
);

describe("the club timezone has one home (#2430)", () => {
  it.each(productionSources.filter((f) => f !== CLUB_TIMEZONE_HOME))(
    "%s — no second zone literal",
    (relPath) => {
      expect(ZONE_LITERAL.test(code.get(relPath)!)).toBe(false);
    },
  );
});

// ---------------------------------------------------------------------------
// Rule 3 (#2601) — no date is parsed in whatever zone the code happens to run in
// ---------------------------------------------------------------------------

/**
 * This is the rule that makes rule 2 load-bearing. Pinning the zone to one
 * constant achieves nothing while half the site's parses never name a zone at
 * all: those take the *runtime's*, which is UTC on Vercel, the visitor's in the
 * browser, and the machine's in CI. On a client component that is a hydration
 * mismatch rather than merely a wrong time, and it shipped as one — a fixture
 * without a kickoff time printed 15:00 on the server and 17:00 in a Belgian
 * browser (#2601).
 *
 * The two banned shapes:
 *
 * - **A parse with no options object.** A `DateTime.from…(value)` call whose
 *   only argument is the value has no `{ zone }`, so it lands in the runtime
 *   zone. The site's two parses — `toDisplayZone` for a stored instant,
 *   `toMatchDisplayZone` for a BFF match date's wall clock — both live in
 *   `dates.ts`, and a caller reaching past them is the drift this catches.
 * - **`DateTime.now()` / `DateTime.local(…)`** unless immediately re-zoned.
 *
 * **A later `.setZone` rescues some of these and not others**, which is why the
 * constructors are split into two lists rather than one.
 *
 * - `fromJSDate` / `fromMillis` / `fromSeconds` take an **instant**. The
 *   parse-time zone cannot change which moment they denote, so
 *   `fromJSDate(d).setZone(z)` really is zone-correct — it is `toDisplayZone`'s
 *   own body. Flagging it would make the rule fail a correct helper, and the
 *   cheap fix for that is deleting the rule.
 * - `fromISO` / `fromSQL` / `fromHTTP` / `fromRFC2822` / `fromFormat` /
 *   `fromObject` take **text or parts**. An offset-less input has already been
 *   read in the runtime zone by the time `setZone` runs, so no later call can
 *   recover it and there is no escape hatch.
 * - `now()` / `local(…)` have no input to misread, so `.setZone` settles them.
 *
 * **Arguments are split by a balanced scan, not by a regex.** The first version
 * of this rule matched the argument list with `[^,()]*`, which cannot span a
 * nested call — so `fromISO(value.trim())` and `fromJSDate(getDate())` were
 * silently unreachable, and `fromFormat`'s arm could never fire at all because
 * its format argument is mandatory. Widening the character class instead would
 * have flagged `fromISO(iso.trim(), { zone })`, a false positive on correct
 * code, which is the failure mode that gets a guard deleted. Counting *real*
 * arguments is the only version that gets both right, and it is a dozen lines.
 *
 * The scan skips string and template literals, so a comma inside a format
 * string (`fromFormat(psd, "dd, MM yyyy")`) does not read as an extra argument
 * and hide an unzoned call.
 *
 * An options argument that is an **object literal** must actually mention
 * `zone`: `fromISO(iso, { locale: "nl" })` names an option but not a zone, and
 * parses in the runtime zone exactly like the bare call. An options argument
 * passed as an identifier is accepted — the rule cannot see inside it, and
 * guessing would be the false positive again.
 *
 * Which zone is named is not checked: `{ zone: "utc" }` is a legitimate answer
 * for stored data, and rule 2 already holds the club zone to one home.
 *
 * **What it cannot see:** a parse that names a zone and names the wrong one.
 * The worst defect #2601 fixed was of that kind — the ICS feed converted a
 * match date it should have read, so it was zoned, pinned, and two hours late.
 * Nor can it see a date read without Luxon at all (`date.getHours()`, which is
 * how `lib/utils/match-time.ts` drifted). Choosing between the two parses stays
 * a reading decision, held by `toMatchDisplayZone`'s docblock and by tests.
 */

/** Every Luxon entry point that can land a value in the runtime zone. */
const PARSE_CALL =
  /\bDateTime\.(fromJSDate|fromISO|fromMillis|fromSeconds|fromFormat|fromObject|fromHTTP|fromRFC2822|fromSQL|now|local)\s*\(/g;

/**
 * Instant input: the parse-time zone cannot change which moment these denote,
 * so a later `.setZone` is a genuine fix — `fromJSDate(d).setZone(z)` is
 * `toDisplayZone`'s own body. Text and parts input get no such hatch, because
 * an offset-less value has already been read in the runtime zone by then.
 */
const RE_ZONABLE = new Set([
  "fromJSDate",
  "fromMillis",
  "fromSeconds",
  "now",
  "local",
]);

/** `fromFormat(text, format, opts?)` — its options sit one place further along. */
const OPTIONS_INDEX: Record<string, number> = { fromFormat: 2 };

/**
 * `now()` and `local(y, m, d, …)` read the clock rather than an input, and take
 * their options *last* rather than at a fixed slot — so their options argument
 * is found by looking for a trailing object literal, not by counting.
 */
const CLOCK_READS = new Set(["now", "local"]);

const optionsArg = (method: string, args: string[]): string | undefined => {
  if (!CLOCK_READS.has(method)) return args[OPTIONS_INDEX[method] ?? 1];
  const last = args.at(-1)?.trim();
  return last?.startsWith("{") ? last : undefined;
};

/**
 * Split a call's arguments at depth 0, honouring nesting and string literals.
 * `open` is the index of the call's `(`. Returns `null` for an unterminated
 * call, which a truncated or unparseable file can produce — treated as "not a
 * finding" rather than crashing the run.
 */
const topLevelArgs = (source: string, open: number): string[] | null => {
  const args: string[] = [];
  const scan = {
    depth: 0,
    start: open + 1,
    quote: null as string | null,
    i: open,
  };

  for (; scan.i < source.length; scan.i++) {
    const ch = source[scan.i]!;
    if (scan.quote) {
      if (ch === "\\") scan.i++;
      else if (ch === scan.quote) scan.quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") scan.quote = ch;
    else if (ch === "(" || ch === "[" || ch === "{") scan.depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (--scan.depth > 0) continue;
      args.push(source.slice(scan.start, scan.i));
      // A zero-argument call reads as one empty argument; report none.
      return args.length === 1 && args[0]!.trim() === "" ? [] : args;
    } else if (ch === "," && scan.depth === 1) {
      args.push(source.slice(scan.start, scan.i));
      scan.start = scan.i + 1;
    }
  }
  return null;
};

/** An options argument counts only if it could carry a zone. */
const namesZone = (arg: string | undefined): boolean => {
  if (arg === undefined) return false;
  const trimmed = arg.trim();
  // An object literal is readable, so read it. Anything else — an identifier, a
  // spread, a call — is opaque, and accepted rather than guessed at.
  return trimmed.startsWith("{") ? /\bzone\b/.test(trimmed) : true;
};

/** Every unzoned parse in one file, as the source text that produced it. */
const findRuntimeZoneParses = (source: string): string[] => {
  const found: string[] = [];
  for (const match of source.matchAll(PARSE_CALL)) {
    const method = match[1]!;
    const open = match.index + match[0].length - 1;
    const args = topLevelArgs(source, open);
    if (args === null) continue;

    if (namesZone(optionsArg(method, args))) continue;
    if (
      RE_ZONABLE.has(method) &&
      /^\s*\.setZone\s*\(/.test(source.slice(open + rest(source, open)))
    ) {
      continue;
    }
    found.push(match[0]);
  }
  return found;
};

/** Offset from a call's `(` to just past its matching `)`. */
const rest = (source: string, open: number): number => {
  const scan = { depth: 0, quote: null as string | null, i: open };
  for (; scan.i < source.length; scan.i++) {
    const ch = source[scan.i]!;
    if (scan.quote) {
      if (ch === "\\") scan.i++;
      else if (ch === scan.quote) scan.quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") scan.quote = ch;
    else if (ch === "(" || ch === "[" || ch === "{") scan.depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (--scan.depth === 0) return scan.i - open + 1;
    }
  }
  return source.length - open;
};

/** The two parses' home, and the only file allowed to reach for either shape. */
const DATE_PARSE_HOME = "lib/utils/dates.ts";

describe("no date is parsed in the runtime zone (#2601)", () => {
  it.each(productionSources.filter((f) => f !== DATE_PARSE_HOME))(
    "%s — every Luxon parse names a zone",
    (relPath) => {
      expect(findRuntimeZoneParses(code.get(relPath)!)).toEqual([]);
    },
  );
});

/**
 * The rule's own coverage, asserted against the shapes it exists to catch and
 * the near-misses it must leave alone. Without this the detector is a claim
 * nothing checks — and two of its arms silently matched nothing when first
 * written, which reads like coverage while providing none.
 */
describe("rule 3 catches what it claims to (#2601)", () => {
  it.each([
    ["DateTime.fromJSDate(date)"],
    ["DateTime.fromISO(iso)"],
    ["DateTime.fromISO(cursor).plus({ months: 1 })"],
    ["DateTime.now()"],
    ["DateTime.local(2026, 8, 3)"],
    ["DateTime.fromObject({ year, month, day: 1 })"],
    ["DateTime.fromObject({ year: 2026 })"],
    ['DateTime.fromFormat(psd, "yyyy-MM-dd HH:mm")'],
    ["DateTime.fromSQL(row.kickoff)"],
    ["DateTime.fromMillis(ms)"],
    // Nested calls — unreachable under the original `[^,()]*` argument match.
    ["DateTime.fromISO(value.trim())"],
    ["DateTime.fromJSDate(getDate())"],
    ['DateTime.fromFormat(value.trim(), "yyyy-MM-dd")'],
    ["DateTime.fromISO(build(a, b))"],
    // A comma inside the format string must not read as an options argument.
    ['DateTime.fromFormat(psd, "dd, MM yyyy")'],
    // Options present, but not a zone among them.
    ['DateTime.fromISO(iso, { locale: "nl" })'],
    // A parse's zone must be named at read time; `.setZone` comes too late.
    ["DateTime.fromISO(iso).setZone(CLUB_TIMEZONE)"],
  ])("flags %s", (snippet) => {
    expect(findRuntimeZoneParses(snippet)).toHaveLength(1);
  });

  it.each([
    ['DateTime.fromISO(iso, { zone: "utc" })'],
    ['DateTime.fromISO(iso.trim(), { zone: "utc" })'],
    ["DateTime.fromJSDate(d, { zone: CLUB_TIMEZONE })"],
    // Instant input: a later re-zone is a real fix, so it must not be flagged.
    ["DateTime.fromJSDate(d).setZone(CLUB_TIMEZONE)"],
    ["DateTime.fromMillis(ms).setZone(CLUB_TIMEZONE)"],
    ["DateTime.now().setZone(CLUB_TIMEZONE)"],
    ["DateTime.fromJSDate(getDate()).setZone(CLUB_TIMEZONE)"],
    ['DateTime.local(2026, 8, 3, { zone: "utc" })'],
    ["DateTime.fromObject({ year, month }, { zone: CLUB_TIMEZONE })"],
    ['DateTime.fromFormat(psd, "yyyy-MM-dd", { zone: CLUB_TIMEZONE })'],
    // Opaque options are accepted rather than guessed at.
    ["DateTime.fromISO(iso, opts)"],
    ["DateTime.utc(2026, 8, 3)"],
  ])("leaves %s alone", (snippet) => {
    expect(findRuntimeZoneParses(snippet)).toEqual([]);
  });

  it("reports every offender in a file, not just the first", () => {
    expect(
      findRuntimeZoneParses(
        "DateTime.fromISO(a); DateTime.fromJSDate(b); DateTime.now();",
      ),
    ).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Rule 4 (#2555) — exactly one visible page headline, and the opening owns it
// ---------------------------------------------------------------------------

/**
 * #2426 rule 3: every public route announces itself with exactly one visible
 * `<h1>`, and the page's opening owns it. Two halves of that are decidable from
 * one file each, and both are the shapes #2555 actually removed:
 *
 * - **No route ships an `sr-only` `<h1>`.** `/nieuws` had one as its *only*
 *   announcement — the news index did not announce itself at all to anyone
 *   looking at it — and `/wedstrijd/[matchId]` had one duplicating a scoreline
 *   that was already on screen. An invisible heading is what a page writes
 *   instead of an opening, which is why banning it is a design rule and not
 *   only an accessibility one.
 * - **A route file does not announce the page itself.** `page.tsx` composes; a
 *   heading in it is a route re-inventing an opening it should have delegated,
 *   which is exactly how the site ended up with thirteen of them. The rule
 *   covers `level={1}` as well as `<h1>` — `<EditorialHeading level={1}>`
 *   renders the tag, and a literal-`<h1>` grep is what undercounted the
 *   openings by seven in the first place (#2426).
 *
 * **Three things it cannot see, named so nobody reads it as more than it is:**
 *
 * - **The same route announcing itself twice across two files.**
 *   `(main)/club/(index)/loading.tsx` renders an opening for *all six* `/club/*`
 *   children, so their streamed HTML carries two `<h1>`s and a loading board
 *   page announces itself as the `/club` index. Reaching that needs the import
 *   graph; the fix is #2432's (moving segment `loading.tsx` files into route
 *   groups), not a regex's.
 * - **A route with no opening at all.** The second arm is satisfied by absence,
 *   so deleting a route's `<PageHero>` leaves it green — which is `/nieuws`'
 *   original defect exactly. Twelve route files legitimately hold no heading
 *   because they delegate, and nothing here tells the two apart.
 * - **An opening hand-rolled in a colocated file.** Seven of the eight routes
 *   #2555 collapsed did it inside `page.tsx` and would have been caught; the
 *   other one, plus `<BoardHero>` and `<JeugdHero>`, lived a file away and
 *   would not have been.
 *
 * The positive form — every route reaches exactly one opening from a named
 * allowlist — is the rule worth having, and it needs the render tree rather
 * than a regex. Filed as the next candidate on the map's parked enforcement
 * patch rather than approximated here.
 */

/**
 * The homepage. Out of scope for #2555 and owned by #2402, and its two `<h1>`s
 * sit in mutually exclusive branches — an empty-state early return, and an
 * `sr-only` fallback emitted only when no featured article gives
 * `<EditorialHero>` a heading to render. A regex sees two headings; the browser
 * never receives more than one. Exempted deliberately rather than by a rule
 * loose enough to let a real second heading through.
 */
const HOMEPAGE = "app/(landing)/(home)/view.tsx";

/** Every opening tag of a level-1 heading, with its attributes. */
const H1_TAG = /<h1\b[^>]*>/g;

/** `<EditorialHeading level={1}>` renders an `<h1>`; a tag grep misses it. */
const RENDERS_LEVEL_ONE = /<h1\b|\blevel=\{1\}/;

/** Everything either arm may scan — the homepage is exempted for both. */
const openingSources = productionSources.filter((f) => f !== HOMEPAGE);

/** Route files — the ones that should compose an opening, not be one. */
const routeFiles = openingSources.filter((relPath) =>
  /(^|\/)page\.tsx$/.test(relPath),
);

describe("no page announces itself invisibly (#2555)", () => {
  it.each(openingSources)("%s — no `sr-only` level-1 heading", (relPath) => {
    const srOnly = [...code.get(relPath)!.matchAll(H1_TAG)].filter((tag) =>
      tag[0].includes("sr-only"),
    );
    expect(srOnly.map((tag) => tag[0])).toEqual([]);
  });
});

describe("the opening owns the headline, not the route (#2555)", () => {
  it.each(routeFiles)(
    "%s — no page-level heading in the route file",
    (relPath) => {
      expect(RENDERS_LEVEL_ONE.test(code.get(relPath)!)).toBe(false);
    },
  );
});

/**
 * Both rules asserted against the shapes they exist to catch and the near-misses
 * they must leave alone — the same coverage check rule 3 carries, for the same
 * reason: an arm that silently matches nothing reads like coverage.
 */
describe("rule 4 catches what it claims to (#2555)", () => {
  it.each([
    ['<h1 className="sr-only">Nieuwsarchief</h1>'],
    ['<h1 className="sr-only">{matchLabel}</h1>'],
    ['<h1 className={cn("sr-only", extra)}>x</h1>'],
  ])("flags %s", (snippet) => {
    expect(
      [...snippet.matchAll(H1_TAG)].filter((t) => t[0].includes("sr-only")),
    ).toHaveLength(1);
  });

  it.each([
    ['<h1 className="grid grid-cols-[1fr_auto_1fr]">'],
    ["<h1>"],
    ['<p className="sr-only">Laden…</p>'],
  ])("leaves %s alone", (snippet) => {
    expect(
      [...snippet.matchAll(H1_TAG)].filter((t) => t[0].includes("sr-only")),
    ).toEqual([]);
  });

  it.each([["<h1>Wedstrijden</h1>"], ["<EditorialHeading level={1}>x"]])(
    "sees %s as a page-level heading",
    (snippet) => {
      expect(RENDERS_LEVEL_ONE.test(snippet)).toBe(true);
    },
  );

  it.each([["<EditorialHeading level={2}>x"], ["<h2>Uitgelicht</h2>"]])(
    "does not read %s as a page-level heading",
    (snippet) => {
      expect(RENDERS_LEVEL_ONE.test(snippet)).toBe(false);
    },
  );
});

// ---------------------------------------------------------------------------
// Rule 5 (#2563) — a BFF-fed route may not cache a failure for longer than 900s
// ---------------------------------------------------------------------------

/**
 * #2433 rule 5: a section that failed to load keeps the page, and that render
 * *succeeds* — so it is written into the ISR cache like any other, and the
 * revalidate window is how long the site repeats it. A degraded render
 * self-heals at the next window; at 86400 it outlives the blip that wrote it by
 * a day. The cap is **900s**, which is what `/ploegen/[slug]` already runs.
 * (The notice such a section is meant to carry is #2576's; today every degrade
 * is silent, which makes the window the only thing bounding it.)
 *
 * Scoped to the BFF because the BFF is the read that fails: Sanity is
 * webhook-fresh, and #2433 left long windows on Sanity-only routes deliberately
 * — `/staf/[slug]` is the one route that degrades a Sanity section and keeps
 * 86400, flagged there rather than silently capped here.
 *
 * **A route is BFF-fed if it or any layout above it reaches the BFF.** Scoping
 * this to "the page file names `BffService`" is what let #2433 count 8 BFF
 * routes: `(landing)/layout.tsx` mounts `<MatchStripSlot>` for the whole group,
 * so `/sponsors` and `/jeugd` inherit a BFF read without naming one, and
 * `/spelers/[slug]` mounts the same slot from its own segment layout. Its read goes through a
 * per-render `cache()`, not a TTL, so it lands in each page's ISR entry. The
 * layout chain is walked here because it is the mechanism; the component graph
 * below the page is not, so a *new* BFF-reading component would need its name
 * added to `BFF_SIGNAL`.
 *
 * **Two deliberate imprecisions.** The `code` map strips comments but re-emits
 * string literals, so an import path alone counts as a signal — over-inclusive,
 * which is the safe direction for a cap. And a BFF-fed page that declares no
 * window at all is skipped: today those are `force-dynamic` or await
 * `searchParams` and cache nothing, and inferring the difference statically
 * costs more than it catches.
 */
const REVALIDATE_CAP_SECONDS = 900;
const BFF_SIGNAL =
  /\b(BffService|MatchStripSlot|readTeamMatches|getFirstTeamStripData)\b/;
const REVALIDATE_WINDOW = /\bexport const revalidate\s*=\s*(\d+)/;

/** Every `layout.tsx` that wraps this route, root first. */
const layoutChain = (relPath: string): string[] => {
  const dirs = relPath.split("/").slice(0, -1);
  return dirs
    .map((_, i) => `${dirs.slice(0, i + 1).join("/")}/layout.tsx`)
    .filter((layoutPath) => code.has(layoutPath));
};

/**
 * The page's own source, the loader beside it (ADR 0003: the reads moved there,
 * #3991) and every layout it renders inside.
 */
const reachesTheBff = (relPath: string): boolean =>
  [relPath, relPath.replace(/page\.tsx$/, "loader.ts"), ...layoutChain(relPath)]
    .filter((f) => code.has(f))
    .some((f) => BFF_SIGNAL.test(code.get(f)!));

/** BFF-fed route files that declare a window — 10 today, never 0. */
const bffFedRouteFiles = productionSources.filter(
  (relPath) =>
    /(^|\/)page\.tsx$/.test(relPath) &&
    reachesTheBff(relPath) &&
    REVALIDATE_WINDOW.test(code.get(relPath)!),
);

describe("a BFF-fed route caps its cache window (#2563)", () => {
  it.each(bffFedRouteFiles)(
    `%s — revalidate stays at or under ${REVALIDATE_CAP_SECONDS}s`,
    (relPath) => {
      const seconds = Number(REVALIDATE_WINDOW.exec(code.get(relPath)!)![1]);
      expect(seconds).toBeLessThanOrEqual(REVALIDATE_CAP_SECONDS);
    },
  );
});

/**
 * The list is derived, so an edit that empties it would read as a pass on every
 * route. Pinned by name, and the layout-chain detector is asserted against the
 * two routes that motivated it — one that inherits the strip and one that looks
 * like it should but does not.
 */
describe("rule 5 checks the routes it claims to (#2563)", () => {
  it.each([
    ["app/(landing)/(home)/page.tsx"],
    ["app/(landing)/jeugd/(index)/page.tsx"],
    ["app/(landing)/sponsors/page.tsx"],
    ["app/(main)/nieuws/[slug]/page.tsx"],
    ["app/(main)/ploegen/[slug]/(detail)/page.tsx"],
    ["app/(main)/spelers/[slug]/page.tsx"],
    ["app/(main)/wedstrijd/[matchId]/page.tsx"],
    ["app/(main)/galerij/[slug]/page.tsx"],
  ])("covers %s", (relPath) => {
    expect(bffFedRouteFiles).toContain(relPath);
  });

  it("sees a route that inherits the strip from its layout", () => {
    const sponsors = "app/(landing)/sponsors/page.tsx";
    expect(BFF_SIGNAL.test(code.get(sponsors)!)).toBe(false);
    expect(layoutChain(sponsors)).toContain("app/(landing)/layout.tsx");
    expect(reachesTheBff(sponsors)).toBe(true);
  });

  it("leaves a Sanity-only route alone", () => {
    expect(reachesTheBff("app/(main)/staf/[slug]/page.tsx")).toBe(false);
    expect(bffFedRouteFiles).not.toContain("app/(main)/staf/[slug]/page.tsx");
  });
});

// Rule 6 (#2691) — "a filtered EmptyState's undo is wired to analytics" — is
// deleted as of #2719. It was a regex-on-source guard checking that a host
// mounted `<EmptyStateUndoAnalytics>`, needed only because wiring analytics
// to a filtered `<EmptyState>`'s undo was a convention, not a compile-time
// requirement. `analyticsSource`/`analyticsFacet` are now required props on
// `EmptyStateAction` (`EmptyState.tsx`) — a host that skips them fails
// `tsgo --noEmit`. Numbering is left as a gap, not renumbered, per this
// file's own convention (rules are referenced by issue number in comments
// elsewhere in the repo).

// ---------------------------------------------------------------------------
// Rule 7 (#2719) — the empty-state-undo global listener stays mounted
// ---------------------------------------------------------------------------

/**
 * The type system guarantees a filtered `<EmptyState>` carries its analytics
 * payload; it says nothing about whether anything ever reads it. Delete the
 * `<EmptyStateUndoTracker />` line from the root layout and every one of
 * rule 6's old five surfaces goes silent — lint, `tsgo`, and the component's
 * own tests (which mount it directly) all stay green, because none of them
 * exercise the layout. This is that missing half.
 */
describe("the empty-state-undo global listener stays mounted (#2719)", () => {
  it("app/layout.tsx mounts <EmptyStateUndoTracker>", () => {
    expect(/<EmptyStateUndoTracker\b/.test(code.get("app/layout.tsx")!)).toBe(
      true,
    );
  });
});

// ---------------------------------------------------------------------------
// Rule 8 (#2645) — no bare `ch` reading measure without a named exemption
// ---------------------------------------------------------------------------

/**
 * DESIGN.md's "The Reading-Measure Exemption Rule" (#2436, #2645): `ch`
 * resolves against the current font's zero-glyph advance, so the same value
 * renders at a different pixel width depending on font and size — drift
 * invisible in review. A reading paragraph takes `var(--container-prose)`
 * instead; a bare `ch` max-width survives only where DESIGN.md names an
 * exemption, and only with an inline comment pointing back at it.
 *
 * This is the rule that failed inside its own branch before it existed:
 * `EditorialHeroShell.stories.tsx` carried a live, hand-copied `max-w-[52ch]`
 * from #2645's first commit until code review caught it by hand. A guard
 * here would have failed that run — which is why this one scans every
 * first-party source file, stories included, with no file-class exemption.
 * `COMMENT_OR_STRING` already does the narrower job a stories-wide carve-out
 * used to stand in for: the one legitimate doc-comment mention of `ch`
 * (`SiteHeader.stories.tsx`, explaining the truncation cap in prose) is
 * stripped as a comment before this pattern ever sees it.
 *
 * **The exemption is pinned by declaration, not by file.** An earlier draft
 * of this rule skipped `VolledigOrganigram.tsx` and `SiteHeader.tsx`
 * entirely once each was known to hold an approved `ch`, which means a
 * second, undocumented `ch` landing anywhere else in either file — a real
 * reading measure this time — would pass silently. Each exempt file below
 * is instead required to match the pattern exactly as many times as it has
 * pinned declarations, and to still contain both the exact approved text and
 * the exemption comment DESIGN.md promises. A file drifting past its pinned
 * count, or losing the declaration or the comment, fails.
 */
const BARE_CH_MAX_WIDTH = /max-w-\[\d*\.?\d+ch\]/;

/** Global twin of `BARE_CH_MAX_WIDTH`, for counting rather than testing. */
const BARE_CH_MAX_WIDTH_G = /max-w-\[\d*\.?\d+ch\]/g;

/** Every match of `BARE_CH_MAX_WIDTH` in an already-stripped source. */
const chOccurrences = (strippedSource: string): number => {
  return [...strippedSource.matchAll(BARE_CH_MAX_WIDTH_G)].length;
};

/**
 * Strip-then-scan, exactly as the shared `code` map already does for every
 * file below — exposed separately so the self-test can run it against raw
 * snippets that were never loaded into that map.
 */
const hasBareChMaxWidth = (source: string): boolean => {
  const stripped = source.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? "" : token,
  );
  return BARE_CH_MAX_WIDTH.test(stripped);
};

/**
 * The exact declaration text DESIGN.md's Reading-Measure Exemption Rule
 * names, one entry per file: helper copy sharing a row with controls
 * (`VolledigOrganigram`'s toolbar caption), and a single-line truncating
 * label (`SiteHeader`'s nav-label cap). Pinning the literal line — not just
 * "this file has a `ch` somewhere" — is what makes a *different* `ch` added
 * later in the same file a failure rather than noise the count-check
 * absorbs.
 */
const CH_EXEMPT_DECLARATIONS: Record<string, readonly string[]> = {
  "components/organigram/OrganigramExplorer/VolledigOrganigram.tsx": [
    '<p className="text-ink max-w-[60ch] text-sm leading-relaxed">',
  ],
  "components/layout/SiteHeader/SiteHeader.tsx": [
    'const NAV_LABEL_TRUNCATE = "block max-w-[14ch] truncate";',
  ],
};

const CH_EXEMPT_FILES = new Set(Object.keys(CH_EXEMPT_DECLARATIONS));

/** The rule's own name — every exempt file must still cite it inline. */
const EXEMPTION_MARKER = "Reading-Measure Exemption Rule";

describe("no bare `ch` reading measure without a named exemption (#2645)", () => {
  it.each(scannableSources.filter((f) => !CH_EXEMPT_FILES.has(f)))(
    "%s — no bare `ch` max-width",
    (relPath) => {
      expect(BARE_CH_MAX_WIDTH.test(code.get(relPath)!)).toBe(false);
    },
  );
});

/**
 * The exemption-comment check needs the file as written, not `code`'s
 * comment-stripped copy — the marker string it looks for lives inside the
 * very comment that map strips. Read once per exempt file, outside the
 * shared pipeline the rest of this suite scans. Whitespace (including the
 * docblock's own `\n *` continuation) is collapsed before matching, because
 * prettier is free to re-wrap a long comment line and split the marker
 * phrase across two — exactly what it did to `SiteHeader.tsx`'s.
 */
const rawExemptSource = new Map(
  Object.keys(CH_EXEMPT_DECLARATIONS).map((relPath) => [
    relPath,
    readFileSync(resolve(srcDir, relPath), "utf8")
      // JSDoc line-continuation (`\n * `) first, or its leading ` * ` reads
      // as a literal asterisk sitting between two collapsed words instead of
      // the space it visually is.
      .replace(/\n\s*\*\s?/g, " ")
      .replace(/\s+/g, " "),
  ]),
);

/**
 * Each exempt file is held to exactly its pinned declarations — no fewer
 * (the exemption going stale, DESIGN.md's promise) and no more (a second,
 * undocumented `ch` the count-only version of this rule could not see).
 */
describe("rule 8's exemptions are pinned to their exact declarations (#2645)", () => {
  it.each(Object.entries(CH_EXEMPT_DECLARATIONS))(
    "%s — matches only its pinned declaration(s)",
    (relPath, declarations) => {
      const source = code.get(relPath)!;
      expect(chOccurrences(source)).toBe(declarations.length);
      for (const declaration of declarations) {
        expect(source).toContain(declaration);
      }
      expect(rawExemptSource.get(relPath)!).toContain(EXEMPTION_MARKER);
    },
  );
});

/**
 * The rule's own coverage — the same convention rules 3 and 4 carry. The
 * near-miss that matters most here is the comment-only mention: without
 * `COMMENT_OR_STRING` stripping, `SiteHeader.stories.tsx`'s doc comment
 * explaining `max-w-[14ch] truncate]` in prose would itself trip the rule.
 * `chOccurrences` gets its own cases too, since it is what makes a *second*
 * `ch` in an exempt file a failure rather than something the boolean check
 * would wave through as "still true".
 */
describe("rule 8 catches what it claims to (#2645)", () => {
  it.each([
    ['<p className="max-w-[52ch] text-xl">'],
    ['className={cn("text-ink max-w-[46ch] mt-2")}'],
    ['const NAV_LABEL_TRUNCATE = "block max-w-[14ch] truncate";'],
    // Fractional and leading-dot forms are valid Tailwind arbitrary values
    // (and valid CSS) — `\d+` alone walked straight past them.
    ['<p className="max-w-[52.5ch] text-xl">'],
    ['<p className="max-w-[.5ch] text-xl">'],
  ])("flags %s", (snippet) => {
    expect(hasBareChMaxWidth(snippet)).toBe(true);
  });

  it.each([
    ['<p className="max-w-[var(--container-prose)] text-xl">'],
    ['<div className="mx-auto flex max-w-[40rem] flex-col">'],
    ['<div className="max-w-3xl">'],
    // A doc comment explaining the pattern in prose, not using it in a class.
    ["// scales like `max-w-[14ch] truncate` today"],
    ["/** bounds the row at `max-w-[52ch]` (retired) */"],
  ])("leaves %s alone", (snippet) => {
    expect(hasBareChMaxWidth(snippet)).toBe(false);
  });

  it("counts every occurrence, not just whether one exists", () => {
    expect(chOccurrences('max-w-[60ch]" ... "max-w-[14ch]')).toBe(2);
  });

  it("counts a fractional `ch` value too", () => {
    expect(chOccurrences('max-w-[52.5ch]" ... "max-w-[60ch]')).toBe(2);
  });

  it("a second, undocumented `ch` in an exempt file changes the count the pinned check relies on", () => {
    const oneApproved =
      '<p className="text-ink max-w-[60ch] text-sm leading-relaxed">';
    const withASecondOne = `${oneApproved}\n<span className="max-w-[30ch]">`;
    expect(chOccurrences(oneApproved)).toBe(1);
    expect(chOccurrences(withASecondOne)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Rule 9 (#2570) — a route's up-link matches its own breadcrumb trail
// ---------------------------------------------------------------------------

/**
 * #2428 §2 picked the trail-depth rule *because* it is "machine-checkable,
 * and needs no per-route judgement" — every route already builds its own
 * `buildBreadcrumbJsonLd([...])` array, so the trail's own length says
 * whether the route gets an up-link, and its own second-to-last entry says
 * where that up-link points. None of that was ever checked: #2570 shipped
 * 17 routes by hand, and #2428 §4's whole justification for not centralising
 * a parent map — "drift stays visible inside one file" — only holds where
 * the trail and the chip live in the same file. Six of the 17 did not when
 * this rule was written: the trail-authoring `page.tsx` was split from the
 * component that renders the chip. `/club/contact` and the three board
 * routes now keep both in one `view.tsx` (#4116); `/club/geschiedenis` is
 * still split, so "visible" needed a reader, not just proximity.
 *
 * Two arms, on every route (a `page.tsx` plus what it imports, see
 * `routeBundleSources` below):
 *
 * - **`Home → self` (2 entries) renders no up-link.** #2428's own rule — an
 *   up-link "exactly when" the trail is deeper than that.
 * - **A deeper trail renders one, pointed at the trail's own parent.** The
 *   up-link's `href` — a page-owned `<UpLink href=…>` or a
 *   `upLink={{ href: … }}` passed to `<PageHero>` / `<UltrasHero>` — must
 *   equal the trail's second-to-last `url`, `SITE_CONFIG.siteUrl` stripped.
 *
 * **Two hops, not a full import graph.** A route's `page.tsx` reaches its
 * trail and its up-link within two local imports: a loader + view route
 * (#3994, #4116) holds both in `view.tsx`, one hop away, and hands the
 * up-link to a component it reaches only through a barrel (`BestuurPage`,
 * `ContactPage`). `routeBundleSources` follows same-package specifiers (`@/…`
 * and relative) two hops from the route file and stops. Barrel re-exports
 * (`@/components/design-system`, `@/components/layout` — anything resolving
 * to an `index.ts`) are dropped rather than followed: nearly every route
 * imports one, and walking into it would pull unrelated components' own
 * `<UpLink>` usage into every route's bundle, which is over-inclusive in the
 * direction that hides a real miss rather than flags a false one.
 *
 * **What this cannot see**, named so nobody reads it as more: a route whose
 * trail and up-link both point at the wrong place, *consistently* — the
 * rule checks the two agree with each other, not that either is correct
 * against the site's real structure. And a route with no
 * `buildBreadcrumbJsonLd` call reachable within two hops is invisible to it
 * entirely (`/jeugd/[slug]`'s 308 resolver, which renders no UI to carry
 * either).
 */
const BREADCRUMB_CALL = /buildBreadcrumbJsonLd\(\s*\[([\s\S]*?)\]\s*\)/;
// The template-literal alternative comes first — `[^,}]+` alone stops at the
// first `}`, which for `` `${SITE_CONFIG.siteUrl}/kalender` `` is the one
// closing the *interpolation*, truncating the value before its own closing
// backtick.
const BREADCRUMB_URL = /\burl:\s*(`(?:\\.|[^`\\])*`|[^,}]+)/g;
const UP_LINK_TAG_HREF = /<UpLink\b[^>]*\bhref=([^\s>]+)/g;
const UP_LINK_PROP_HREF = /\bupLink=\{\{\s*href:\s*([^,]+),/g;
const IMPORT_SPECIFIER = /\bfrom\s+["']([^"']+)["']/g;

/**
 * Strip the wrapping quote/backtick and the site-origin interpolation, so a
 * trail's literal `` `${SITE_CONFIG.siteUrl}/kalender` `` and an up-link's
 * `"/kalender"` — or both sides' `` `/ploegen/${slug}` `` — compare equal.
 */
const normalizeHref = (raw: string): string => {
  return raw
    .trim()
    .replace(/^[`"']|[`"']$/g, "")
    .replace(/\$\{SITE_CONFIG\.siteUrl\}/g, "");
};

/** Every `url:` value in a route's first `buildBreadcrumbJsonLd([...])` call,
 *  in trail order — `undefined` when the source makes no such call. */
const breadcrumbUrls = (source: string): string[] | undefined => {
  const call = BREADCRUMB_CALL.exec(source);
  if (!call) return undefined;
  return [...call[1]!.matchAll(BREADCRUMB_URL)].map((m) => m[1]!.trim());
};

/**
 * A matched href is a route-owned literal — a quoted string or a template
 * literal — only when it starts with a quote or a backtick. A bare
 * identifier (`upLink.href`) is the shape `<PageHero>` and `<UltrasHero>`
 * themselves use to *forward* a prop they received, not a route naming its
 * parent, and both components' own source is reachable in a route's bundle
 * (`<UltrasHero>` at hop 1 for `/club/ultras`, `<PageHero>` wherever its
 * directory import happens to resolve). Discriminating by value shape, not
 * by which pattern matched first, is what makes counting every match safe
 * (#2799 review round 3) — a naive collect-and-count over-counts on every
 * route whose bundle reaches either component's own pass-through line.
 */
const isLiteralHref = (raw: string): boolean => {
  return /^[`"']/.test(raw.trim());
};

/**
 * Every up-link href *literal* the bundle renders — real call sites only,
 * pass-through forwards filtered out — in the order they appear. Empty when
 * the source renders none.
 */
const upLinkHrefs = (source: string): string[] => {
  const propHrefs = [...source.matchAll(UP_LINK_PROP_HREF)].map((m) => m[1]!);
  const tagHrefs = [...source.matchAll(UP_LINK_TAG_HREF)].map((m) => m[1]!);
  return [...propHrefs, ...tagHrefs].filter(isLiteralHref);
};

/** Resolve one `import … from "SPECIFIER"` to a repo-relative source path —
 *  `@/x` → `x`, `./x` / `../x` → resolved against `fromPath`'s own
 *  directory — or `undefined` for a package specifier (`next/…`, `effect`,
 *  …) or a target this tree doesn't have (an asset, a type-only `.json`).
 *  Barrel `index.ts` targets resolve to `undefined` too — see the docblock
 *  above. */
const resolveImport = (
  fromPath: string,
  specifier: string,
): string | undefined => {
  const dir = fromPath.split("/").slice(0, -1).join("/");
  const toTarget = (): string | undefined => {
    if (specifier.startsWith("@/")) return specifier.slice(2);
    if (!specifier.startsWith(".")) return undefined;
    return new URL(specifier, `file:///${dir}/`).pathname.slice(1);
  };
  const target = toTarget();
  if (target === undefined) return undefined;
  for (const ext of [".tsx", ".ts"]) {
    if (code.has(`${target}${ext}`)) return `${target}${ext}`;
  }
  return undefined;
};

/** Every source a route file imports directly — package specifiers and
 *  barrels dropped, per `resolveImport`. */
const importedSources = (relPath: string): string[] => {
  const specifiers = [
    ...(code.get(relPath) ?? "").matchAll(IMPORT_SPECIFIER),
  ].map((m) => m[1]!);
  const resolved = specifiers
    .map((spec) => resolveImport(relPath, spec))
    .filter((f): f is string => f !== undefined);
  return [...new Set(resolved)];
};

/** The route file's own source, plus everything it imports (hop 1) and
 *  everything *those* import (hop 2) — see the docblock above for why two
 *  hops and why barrels are excluded rather than walked. */
const routeBundleSources = (relPath: string): string[] => {
  const hop1 = importedSources(relPath);
  const hop2 = hop1.flatMap((f) => importedSources(f));
  return [relPath, ...hop1, ...hop2];
};

/** A route's own source concatenated with its two-hop import bundle. */
const bundleCode = (relPath: string): string => {
  return routeBundleSources(relPath)
    .map((f) => code.get(f))
    .filter((s): s is string => s !== undefined)
    .join("\n");
};

/** Route files whose bundle reaches a `buildBreadcrumbJsonLd` call — the
 *  ones this rule can hold to anything. */
const breadcrumbRouteFiles = routeFiles.filter(
  (relPath) => breadcrumbUrls(bundleCode(relPath)) !== undefined,
);

describe("the up-link matches the route's own breadcrumb trail (#2570)", () => {
  it.each(breadcrumbRouteFiles)(
    "%s — exactly one up-link, present and targeted exactly when the trail depth calls for it",
    (relPath) => {
      const source = bundleCode(relPath);
      const urls = breadcrumbUrls(source)!;
      const hrefs = upLinkHrefs(source);

      if (urls.length <= 2) {
        // #2428's own rule: "Home -> self" renders none — not zero-or-more,
        // exactly zero. A stray one here is the trail-depth exception this
        // whole rule exists to hold routes to.
        expect(hrefs).toHaveLength(0);
        return;
      }

      // The AC's "One up-link ... exactly when" — not "at least one": a
      // route that accidentally rendered two would have had only the first
      // validated before this counted every match.
      expect(hrefs).toHaveLength(1);
      const parent = normalizeHref(urls[urls.length - 2]!);
      expect(normalizeHref(hrefs[0]!)).toBe(parent);
    },
  );
});

/**
 * The list is derived, so an edit that emptied it would read as a pass on
 * every route — the same coverage pin rule 5 carries. Named here are the
 * routes that motivated the two-hop bundle in the first place: without it,
 * every one of these five is invisible to the rule (`club/bestuur/page.tsx`
 * does not even contain the string `buildBreadcrumbJsonLd`).
 */
describe("rule 9 catches what it claims to (#2570)", () => {
  it.each([
    ["app/(main)/club/contact/page.tsx"],
    ["app/(main)/club/geschiedenis/page.tsx"],
    ["app/(main)/club/bestuur/page.tsx"],
    ["app/(main)/club/jeugdbestuur/page.tsx"],
    ["app/(main)/club/angels/page.tsx"],
    ["app/(main)/club/[slug]/page.tsx"],
    ["app/(main)/nieuws/[slug]/page.tsx"],
    ["app/(main)/tegenstander/[clubId]/page.tsx"],
  ])("covers %s", (relPath) => {
    expect(breadcrumbRouteFiles).toContain(relPath);
  });

  it("reaches the shared board view from a board route one hop away", () => {
    const bundle = routeBundleSources("app/(main)/club/bestuur/page.tsx");
    expect(bundle).toContain("app/(main)/club/board-page/view.tsx");
  });

  it("does not walk into a barrel it imports", () => {
    expect(importedSources("app/(main)/club/word-lid/page.tsx")).not.toContain(
      "components/design-system/index.ts",
    );
  });

  it("extracts url: values in trail order", () => {
    const source = `buildBreadcrumbJsonLd([
      { name: "Home", url: SITE_CONFIG.siteUrl },
      { name: "Kalender", url: \`\${SITE_CONFIG.siteUrl}/kalender\` },
      { name: opponentName, url: pageUrl },
    ])`;
    expect(breadcrumbUrls(source)).toEqual([
      "SITE_CONFIG.siteUrl",
      "`${SITE_CONFIG.siteUrl}/kalender`",
      "pageUrl",
    ]);
  });

  it("reads both up-link shapes", () => {
    expect(upLinkHrefs('<UpLink href="/nieuws" label="Nieuws" />')).toEqual([
      '"/nieuws"',
    ]);
    expect(upLinkHrefs('upLink={{ href: "/club", label: "De club" }}')).toEqual(
      ['"/club"'],
    );
    expect(
      upLinkHrefs("upLink={{ href: `/ploegen/${slug}`, label: displayName }}"),
    ).toEqual(["`/ploegen/${slug}`"]);
    expect(upLinkHrefs("<PageHero headline={x} />")).toEqual([]);
  });

  it("filters a pass-through <UpLink> forwarding a prop it received", () => {
    // The exact shape <PageHero> and <UltrasHero> render internally.
    expect(
      upLinkHrefs(
        '<UpLink href={upLink.href} label={upLink.label} tone="cream" />',
      ),
    ).toEqual([]);
  });

  it("counts every real up-link literal, not just the first", () => {
    const source = `
      <UpLink href="/kalender" label="Kalender" />
      <UpLink href="/ploegen" label="Ploegen" />
    `;
    expect(upLinkHrefs(source)).toEqual(['"/kalender"', '"/ploegen"']);
  });

  it("counts a route-owned literal alongside a pass-through it reaches via a hop", () => {
    // /club/ultras's own shape: the page's real upLink prop, plus
    // <UltrasHero>'s own pass-through line, both in the same bundle.
    const source = `
      upLink={{ href: "/club", label: "De club" }}
      <UpLink href={upLink.href} label={upLink.label} tone="cream" className="self-start" />
    `;
    expect(upLinkHrefs(source)).toEqual(['"/club"']);
  });

  it("normalizes a template-literal trail URL and a plain href to the same string", () => {
    expect(normalizeHref("`${SITE_CONFIG.siteUrl}/kalender`")).toBe(
      "/kalender",
    );
    expect(normalizeHref('"/kalender"')).toBe("/kalender");
  });

  it("normalizes a dynamic trail segment and a dynamic href to the same string", () => {
    expect(normalizeHref("`${SITE_CONFIG.siteUrl}/ploegen/${slug}`")).toBe(
      "/ploegen/${slug}",
    );
    expect(normalizeHref("`/ploegen/${slug}`")).toBe("/ploegen/${slug}");
  });

  it("flags a 2-entry trail that renders an up-link anyway", () => {
    const source = `
      buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Ploegen", url: \`\${SITE_CONFIG.siteUrl}/ploegen\` },
      ])
      <UpLink href="/ploegen" label="Ploegen" />
    `;
    const urls = breadcrumbUrls(source)!;
    expect(urls).toHaveLength(2);
    expect(upLinkHrefs(source)).toHaveLength(1);
  });

  it("flags a deeper trail whose up-link targets the wrong parent", () => {
    const source = `
      buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Kalender", url: \`\${SITE_CONFIG.siteUrl}/kalender\` },
        { name: opponentName, url: pageUrl },
      ])
      <UpLink href="/ploegen" label="Kalender" />
    `;
    const urls = breadcrumbUrls(source)!;
    const parent = normalizeHref(urls[urls.length - 2]!);
    expect(normalizeHref(upLinkHrefs(source)[0]!)).not.toBe(parent);
  });

  it("flags a deeper trail that renders two up-links", () => {
    const source = `
      buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Kalender", url: \`\${SITE_CONFIG.siteUrl}/kalender\` },
        { name: opponentName, url: pageUrl },
      ])
      <UpLink href="/kalender" label="Kalender" />
      <UpLink href="/kalender" label="Kalender" />
    `;
    expect(upLinkHrefs(source)).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Rule 10 (#2505) — a repository method with no caller renders nothing, silently
// ---------------------------------------------------------------------------

/**
 * The exact bug #2505's own round 1 shipped, generalised: `getPlaceholder()`
 * was declared on the old `HomepageRepositoryInterface` tag, implemented
 * against real GROQ, and exercised three times by its own repository test
 * (today `lib/repositories/tests/homepage.repository.test.ts`) —
 * so `pnpm test:coverage` reported it fully covered while its only intended
 * caller, `(landing)/page.tsx`, had not been written yet. Coverage measures
 * that a line ran, not that anything outside the test file depends on it
 * running; a repository function invoked only by its own unit test is
 * structurally indistinguishable, to that number, from one wired into a
 * live page.
 *
 * Same silent-failure shape `ArticleBody.serializer-completeness.test.tsx`'s
 * docblock already names for a schema type declared but missing from the
 * serializer map (#2275's `qaSectionDivider`): declared, never wired,
 * nothing catches it. That guard holds one surface (Portable Text body
 * blocks) to "every declared type resolves to a handler." This one holds
 * every repository to the mirror rule: every exported query function
 * resolves to a caller.
 *
 * `failed-read-boundaries.test.ts` (gone in #4126: each route's failed-read
 * cases are its loader test now) called itself a pin for the specific
 * routes #2563 touched and named rule 5 in this file as "the rule that
 * scales." This is that rule for the repository layer: it covers every
 * repository under `lib/repositories/`, forever, the way rules 1-9 above
 * cover their own bug class site-wide rather than one ticket's routes.
 *
 * **One shape: query functions (#3981, #3996, ADR 0002).** A repository is a
 * module of plain query functions that require `SanityService`
 * (`export const findSponsors = Effect.fn(...)`), never a `Context.Service`
 * tag: a repository file that holds a tag, or no query function at all,
 * fails the file load. A caller is a file that names the repository's
 * module in an import path (`…/sponsor.repository"`) AND names the function
 * (called or passed as a value) outside its imports: two independent
 * signals, so a same-named function in another module is no match. Its own
 * test may sit beside it or in `tests/` (the module rules).
 *
 * **What this cannot see**, named so nobody reads it as more: a function
 * called only from a Storybook story or another repository's `.test.ts` file
 * reads as covered when it arguably still lacks a production reader — this
 * rule's bar is "outside the repository's own test file," not "outside every
 * test file," deliberately the narrower, provable claim: a real orphan
 * (#2505's own) has *zero* callers anywhere outside its own repository's
 * test, not merely zero *production* callers.
 */
const REPOSITORY_FILE = /\.repository\.ts$/;
const repositoryFiles = scannableSources.filter((relPath) =>
  REPOSITORY_FILE.test(relPath),
);

const SERVICE_TAG = /extends Context\.Service/;
const QUERY_FUNCTION = /export const (\w+) = Effect\.fn\(/g;

interface RepositoryDeclaration {
  file: string;
  methods: string[];
}

/** Every query function `source` exports, in source order. Throws for a
 *  repository file in the old tag shape, or with no query function: a silent
 *  pass over a file it cannot read is the failure this rule exists to close. */
const queryFunctionsOf = (file: string, source: string): string[] => {
  if (SERVICE_TAG.test(source)) {
    throw new Error(
      `${file}: a repository is a module of query functions, not a Context.Service tag (ADR 0002).`,
    );
  }
  const methods = [...source.matchAll(QUERY_FUNCTION)].map((m) => m[1]!);
  if (methods.length === 0) {
    throw new Error(
      `${file}: expected "export const findX = Effect.fn(...)" — what this rule keys callers off of.`,
    );
  }
  return methods;
};

/** One entry per `*.repository.ts` file — every query function it exports. */
const repositories: RepositoryDeclaration[] = repositoryFiles.map((file) => ({
  file,
  methods: queryFunctionsOf(file, code.get(file)!),
}));

const IMPORT_DECLARATION = /^\s*import\s[^;]*?\sfrom\s*["'][^"']+["'];?/gm;

/** True when a source file both imports the repository's module and names the
 *  query function `fn` outside its imports — the rule's two signals. */
const callsQueryFunction = (
  source: string,
  moduleName: string,
  fn: string,
): boolean =>
  new RegExp(`["'/]${moduleName.replaceAll(".", "\\.")}["']`).test(source) &&
  // A use outside the import: an unused import is not a caller.
  new RegExp(`\\b${fn}\\b`).test(source.replace(IMPORT_DECLARATION, ""));

/** Every scannable source that could plausibly call `repo`'s functions —
 *  everything except the repository's own declaration file and its own
 *  test file, beside it or in `tests/` (see the docblock's "what this cannot
 *  see" for the boundary). */
const callerCandidates = (repo: RepositoryDeclaration): string[] => {
  const ownTests = [
    repo.file.replace(/\.ts$/, ".test.ts"),
    repo.file.replace(/([^/]+)\.ts$/, "tests/$1.test.ts"),
  ];
  return scannableSources.filter(
    (relPath) => relPath !== repo.file && !ownTests.includes(relPath),
  );
};

const hasCaller = (repo: RepositoryDeclaration, method: string): boolean =>
  callerCandidates(repo).some((relPath) =>
    callsQueryFunction(code.get(relPath)!, basename(repo.file, ".ts"), method),
  );

/**
 * Pinned by declaration, not by file — rule 8's own convention (see that
 * rule's docblock for why a file-wide carve-out would hide a *second*,
 * undocumented orphan landing in the same file). Each entry here is a real
 * orphan this rule found, deliberately not fixed inside the PR that added
 * the rule, with a follow-up issue tracking its resolution.
 */
const ORPHAN_EXEMPTIONS: Record<string, readonly string[]> = {};

const isExempt = (file: string, method: string): boolean => {
  return (ORPHAN_EXEMPTIONS[file] ?? []).includes(method);
};

describe("a repository method with no caller renders nothing, silently (#2505)", () => {
  const cases = repositories.flatMap((repo) =>
    repo.methods
      .filter((method) => !isExempt(repo.file, method))
      .map((method) => [repo.file, method] as const),
  );
  it.each(cases)(
    "%s — %s has at least one caller outside its own test file",
    (file, method) => {
      const repo = repositories.find((r) => r.file === file)!;
      expect(hasCaller(repo, method)).toBe(true);
    },
  );

  // The exemption list is itself pinned: an orphan that gains a real caller
  // must have its exemption removed (rule 8's own "no fewer, no more" bar),
  // and this fails loudly the day that happens rather than quietly stop
  // testing a method that no longer needs the carve-out.
  //
  // One always-registered test looping the list internally, not `it.each` —
  // `it.each([])` throws "No test found in suite" under Vitest 4 and 5 rather than
  // registering zero tests, and a conditional `describe` around it would
  // make the pin itself disappear from the report the moment the map is
  // empty (the common case — every orphan found so far has been fixed, not
  // carved out), leaving rule 10's "no fewer, no more" bar structurally
  // unenforced. This test stays in the report either way: vacuously true
  // when the map is empty, and it still fails per-entry when it isn't.
  it("exemptions stay pinned to a real, still-live orphan", () => {
    const exempted = Object.entries(ORPHAN_EXEMPTIONS).flatMap(
      ([file, methods]) => methods.map((method) => [file, method] as const),
    );
    for (const [file, method] of exempted) {
      const repo = repositories.find((r) => r.file === file)!;
      expect(hasCaller(repo, method), `${file} — ${method}`).toBe(false);
    }
  });
});

/**
 * The list is derived, so an edit that emptied it would read as a pass on
 * every repository — the same coverage pin rules 5 and 9 carry.
 * `queryFunctionsOf` and `callsQueryFunction` get their own cases too, since
 * they are what refuses a tag repository and makes a same-named function from
 * another module a non-match instead of a false pass (mirrors rule 9's own
 * `chOccurrences`/`upLinkHrefs` self-tests).
 */
describe("rule 10 catches what it claims to (#2505)", () => {
  it("covers every repository under lib/repositories/", () => {
    expect(repositoryFiles).toHaveLength(14);
    expect(repositoryFiles).toContain(
      "lib/repositories/homepage.repository.ts",
    );
  });

  it("reads each repository's query functions", () => {
    const sponsorRepo = repositories.find(
      (r) => r.file === "lib/repositories/sponsor.repository.ts",
    )!;
    expect(sponsorRepo.methods).toEqual([
      "findSponsors",
      "findMatchbalSponsor",
      "findMatchbals",
    ]);
    expect(callerCandidates(sponsorRepo)).not.toContain(
      "lib/repositories/tests/sponsor.repository.test.ts",
    );
  });

  it("refuses a repository in the old tag shape", () => {
    const tag = `export class FooRepository extends Context.Service<FooRepository, FooRepositoryInterface>()("@kcvv/web/FooRepository") {}`;
    expect(() =>
      queryFunctionsOf("lib/repositories/foo.repository.ts", tag),
    ).toThrow(/not a Context\.Service tag/);
  });

  it("refuses a repository with no query function, instead of passing it", () => {
    expect(() =>
      queryFunctionsOf(
        "lib/repositories/foo.repository.ts",
        "export const x = 1;",
      ),
    ).toThrow(/expected "export const findX = Effect\.fn/);
  });

  it("matches a caller that imports the module and uses the function", () => {
    const caller = `import { findSponsors } from "@/lib/repositories/sponsor.repository";\nyield* findSponsors();`;
    expect(
      callsQueryFunction(caller, "sponsor.repository", "findSponsors"),
    ).toBe(true);
    // A function passed as a value is a caller too.
    expect(
      callsQueryFunction(
        `import { findSponsors } from "./sponsor.repository";\nEffect.all([findSponsors()]).pipe(Effect.andThen(findMatchbals));`,
        "sponsor.repository",
        "findMatchbals",
      ),
    ).toBe(true);
  });

  it("refuses an import with no use, a lookalike module and a bare name", () => {
    // An import with no use is not a caller.
    expect(
      callsQueryFunction(
        `import {\n  findSponsors,\n  findMatchbals,\n} from "@/lib/repositories/sponsor.repository";\nfindMatchbals();`,
        "sponsor.repository",
        "findSponsors",
      ),
    ).toBe(false);
    // A module whose name only ends the same is not this one.
    expect(
      callsQueryFunction(
        `import { findSponsors } from "./matchbal-sponsor.repository";\nfindSponsors();`,
        "sponsor.repository",
        "findSponsors",
      ),
    ).toBe(false);
    // The same name from another module is not a caller.
    expect(
      callsQueryFunction(
        "yield* findSponsors();",
        "sponsor.repository",
        "findSponsors",
      ),
    ).toBe(false);
  });

  it("reproduces #2505's own regression: a function called only by its own test file has no caller", () => {
    // The test file passes both signals (it imports the module and names the
    // function), so only `callerCandidates` leaving it out stops the function
    // reading as wired into a page.
    const homepageRepo = repositories.find(
      (r) => r.file === "lib/repositories/homepage.repository.ts",
    )!;
    const ownTest = "lib/repositories/tests/homepage.repository.test.ts";
    expect(scannableSources).toContain(ownTest);
    expect(
      homepageRepo.methods.some((method) =>
        callsQueryFunction(code.get(ownTest)!, "homepage.repository", method),
      ),
    ).toBe(true);
    expect(callerCandidates(homepageRepo)).not.toContain(ownTest);
  });
});

// ---------------------------------------------------------------------------
// Rule 11 (#2578) — the external mark is <ExternalMark />, never a literal arrow
// ---------------------------------------------------------------------------

/**
 * #2547's decision: the mark that tells a visitor a link hands them to a
 * third party is `<ExternalMark />` — one primitive carrying the Phosphor
 * glyph and the Dutch `sr-only` announcement together — never a bare arrow
 * character typed into a span. Two arrows painted that role before this
 * ticket: `↗` and, on exactly two ticket-shop CTAs, `→`. The guard holds
 * two separate claims apart rather than banning either glyph outright,
 * because `→` is also — far more often — the internal "stay on the site"
 * glyph `<EditorialLink>`, `<Button>`, `<TicketStub>` and a dozen other
 * components render at rest; banning it site-wide would be rule 9's own
 * mistake in reverse, flagging correct code as a defect.
 *
 * - **`↗` never appears in shipped code.** Every production sighting of
 *   this glyph, before this ticket, was the external mark — #2547's own
 *   audit found no other user of it anywhere in the tree. Two sightings
 *   are pinned exemptions below, not violations: both are homepage-owned
 *   and both #2547 itself handed to #2402 rather than folding into this
 *   ticket's 9-file population — an *internal* link wearing the external
 *   arrow, which is the homepage critique map's defect to fix, not a swap
 *   this ticket makes.
 * - **An anchor-like element (`<a>`/`<Link>`) that wires a literal
 *   `target="_blank"` on its OWN opening tag may not also carry a literal
 *   `→` in its OWN body.** Element-scoped, not file-scoped — a first
 *   attempt at this rule was file-granular (like rule 5's `BFF_SIGNAL`/
 *   `REVALIDATE_WINDOW` co-occurrence), and review round 1 caught that it
 *   would fail correct code: `SiteFooter.tsx` already has `target="_blank"`
 *   socials, so an ordinary, unrelated internal `Alle nieuws →` CTA added
 *   anywhere else in that file would have failed a rule it never actually
 *   broke. `hasRelatedInternalArrow` below finds each anchor-like opening
 *   tag that itself carries `target="_blank"`, then reads only the text
 *   between that tag and its own matching closer — `<a>`/`<Link>` never
 *   self-nest in this codebase, so "the next `</a>` or `</Link>`" is
 *   unambiguously that element's own closer, not a sibling's.
 * - **No sr-only announcement is ever English again.** #2547 rule 4 — "the
 *   sentence goes where the box goes" — is a site-wide invariant now that
 *   `<ExternalMark>` exists, and review round 1 caught one surviving
 *   English announcement this ticket's own `it.each` list never named:
 *   `ArticleBody`'s social-link branch. `hasEnglishAnnouncement` below is
 *   the regression guard for that class of miss, not just that one line.
 *
 * **What this cannot see**, named so nobody reads it as more: a
 * `target="_blank"` built from a spread object
 * (`{...{ target: "_blank" }}`, `ClubshopBanner`'s own shape) rather than
 * the literal attribute string. Not chased on purpose — `ClubshopBanner`
 * is itself one of the two pinned `↗` exemptions below, and it is
 * #2402's file to fix, not this rule's to catch by a different door.
 *
 * **This file's own prose** uses `→` throughout (this docblock included)
 * to explain the rule it enforces — that is exactly why `SELF` is excluded
 * from `scannableSources`/`productionSources` upstream in this file, the
 * same exclusion every other rule here already relies on. No special
 * casing needed for rule 11.
 */
const EXTERNAL_ARROW_GLYPH = "↗";
const INTERNAL_ARROW_GLYPH = "→";
const ENGLISH_ANNOUNCEMENT = "opens in new tab";

/** True when `source` contains the retired external-mark glyph ↗ at all. */
const hasExternalArrowGlyph = (source: string): boolean => {
  return source.includes(EXTERNAL_ARROW_GLYPH);
};

/** True when `source` still carries the pre-#2578 English sr-only
 *  announcement anywhere — every announcement is Dutch now (rule 4). */
const hasEnglishAnnouncement = (source: string): boolean => {
  return source.includes(ENGLISH_ANNOUNCEMENT);
};

/** An anchor-like opening tag (`<a>` or `<Link>`) whose own attributes
 *  carry a literal `target="_blank"` — group 1 captures the tag name so
 *  the matching closer can be found. */
const ANCHOR_LIKE_OPEN_WITH_BLANK = /<(a|Link)\b[^>]*\btarget="_blank"[^>]*>/g;

/**
 * True when an anchor-like element that wires its OWN literal
 * `target="_blank"` also carries a literal `→` in its OWN body (the text
 * between its opening tag and its own matching closing tag) — never a
 * file-wide co-occurrence. `<a>`/`<Link>` don't self-nest in this
 * codebase, so the next matching closer after an opening tag is
 * unambiguously that element's own.
 */
const hasRelatedInternalArrow = (source: string): boolean => {
  for (const match of source.matchAll(ANCHOR_LIKE_OPEN_WITH_BLANK)) {
    const tagName = match[1]!;
    const bodyStart = match.index + match[0].length;
    const closeTag = `</${tagName}>`;
    const closeIdx = source.indexOf(closeTag, bodyStart);
    const body =
      closeIdx === -1
        ? source.slice(bodyStart)
        : source.slice(bodyStart, closeIdx);
    if (body.includes(INTERNAL_ARROW_GLYPH)) return true;
  }
  return false;
};

/**
 * Handed to #2402 by #2547's own resolution comment, not this ticket's
 * 9-file population — both render an *internal* link wearing the external
 * mark. Pinned by file, mirroring rule 8's and rule 10's exemption tables.
 */
const EXTERNAL_ARROW_EXEMPTIONS = new Set([
  // "Volledige kalender ↗" — an internal /kalender link. #2547: "under
  // rule 5 its ↗ is simply false." Not this ticket's to fix.
  "components/home/UpcomingMatches/UpcomingMatchesClient.tsx",
  // A literal ↗ inside an inverted <LinkButton> whose label already names
  // Brandsfit — rule 1 deletes it, but #2547 handed the whole file to
  // #2402 rather than this ticket.
  "components/home/ClubshopBanner/ClubshopBanner.tsx",
]);

const externalArrowSources = productionSources.filter(
  (relPath) => !EXTERNAL_ARROW_EXEMPTIONS.has(relPath),
);

describe("the external mark is <ExternalMark />, never a literal arrow (#2578)", () => {
  it.each(externalArrowSources)("%s — no literal ↗", (relPath) => {
    expect(hasExternalArrowGlyph(code.get(relPath)!)).toBe(false);
  });

  it.each(productionSources)(
    '%s — no target="_blank" element also carries a literal → in its own body',
    (relPath) => {
      expect(hasRelatedInternalArrow(code.get(relPath)!)).toBe(false);
    },
  );

  it.each(productionSources)(
    "%s — every sr-only announcement is Dutch, never English",
    (relPath) => {
      expect(hasEnglishAnnouncement(code.get(relPath)!)).toBe(false);
    },
  );
});

/**
 * The exemption list is itself pinned: an exemption that has genuinely lost
 * its ↗ must have the entry removed (rule 8's own "no fewer, no more" bar),
 * and this fails loudly the day that happens rather than quietly stop
 * testing a file that no longer needs the carve-out.
 */
describe("rule 11's exemptions stay pinned to a real, still-live ↗ (#2578)", () => {
  it.each([...EXTERNAL_ARROW_EXEMPTIONS])(
    "%s — still actually carries ↗",
    (relPath) => {
      expect(hasExternalArrowGlyph(code.get(relPath)!)).toBe(true);
    },
  );
});

/**
 * The lists are derived, so an edit that emptied either would read as a
 * pass on every route — the same coverage pin rules 5, 9 and 10 carry.
 * Every case below calls the actual detector functions the `it.each`
 * blocks above call — not a re-derived inline expression — so inverting or
 * deleting a detector's real behaviour fails these too, per review round 1
 * finding 5.
 */
describe("rule 11 catches what it claims to (#2578)", () => {
  it("covers every one of this ticket's 9 fixed files", () => {
    const fixed = [
      "components/article/ArticleBody/ArticleBody.tsx",
      "app/(main)/evenementen/[slug]/EventDetailCtas.tsx",
      "components/article/blocks/EventDetailBlock/EventDetailBlock.tsx",
      "components/article/blocks/EventFactInline/EventFactInline.tsx",
      "components/club/ContactPage/ContactPage.tsx",
      "app/(main)/club/ultras/UltrasHero.tsx",
      "app/(main)/club/ultras/page.tsx",
      "components/sponsors/FeaturedSponsorCard/FeaturedSponsorCard.tsx",
      "components/club/MembershipForm/MembershipForm.tsx",
    ];
    expect(fixed).toHaveLength(9);
    for (const file of fixed) {
      expect(externalArrowSources).toContain(file);
    }
  });

  it("does not flag the two files this ticket deliberately leaves for #2402", () => {
    expect(externalArrowSources).not.toContain(
      "components/home/UpcomingMatches/UpcomingMatchesClient.tsx",
    );
    expect(externalArrowSources).not.toContain(
      "components/home/ClubshopBanner/ClubshopBanner.tsx",
    );
  });

  it("flags a literal ↗ landing in an unexempted file", () => {
    expect(
      hasExternalArrowGlyph(
        "export const X = () => <a>Bezoek ons <span aria-hidden>↗</span></a>;",
      ),
    ).toBe(true);
  });

  it("leaves a file with no ↗ at all alone", () => {
    expect(
      hasExternalArrowGlyph("export const X = () => <a>Bezoek ons</a>;"),
    ).toBe(false);
  });

  it('flags a target="_blank" element that carries a bare → in its own body', () => {
    const offender = `<a href={x} target="_blank">Bestel <span aria-hidden>→</span></a>`;
    expect(hasRelatedInternalArrow(offender)).toBe(true);
  });

  it("flags the same defect on a next/link <Link>, not only a bare <a>", () => {
    const offender = `<Link href={x} target="_blank">Bestel <span aria-hidden>→</span></Link>`;
    expect(hasRelatedInternalArrow(offender)).toBe(true);
  });

  it('leaves an element alone that renders → with no target="_blank" on it', () => {
    const internal = `<a href="/kalender">Volledige kalender <span aria-hidden>→</span></a>`;
    expect(hasRelatedInternalArrow(internal)).toBe(false);
  });

  // The exact false positive review round 1 caught: SiteFooter's own shape
  // — a target="_blank" social link with no arrow in IT, and an unrelated
  // internal → CTA living in a DIFFERENT element in the same file. A
  // file-granular co-occurrence check would have flagged this; the
  // element-scoped one must not.
  it('does not flag an unrelated internal → CTA sharing a file with an unrelated target="_blank" social link', () => {
    const siteFooterShape = `
      <a href="https://facebook.com/KCVVElewijt" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
        <FacebookLogo aria-hidden="true" />
      </a>
      <Link href="/nieuws" className="prose-link">
        Alle nieuws <span aria-hidden="true">→</span>
      </Link>
    `;
    expect(hasRelatedInternalArrow(siteFooterShape)).toBe(false);
  });

  it('does not chase a target="_blank" built from a spread object', () => {
    // ClubshopBanner's own shape — `target: "_blank"` inside an object
    // literal never matches the attribute-string pattern this rule reads,
    // deliberately, since the file is already a pinned ↗ exemption above.
    const spread = `<LinkButton href={x} {...{ target: "_blank", rel: "noopener noreferrer" }}>Naar de shop <span>↗</span></LinkButton>`;
    expect(hasRelatedInternalArrow(spread)).toBe(false);
  });

  it("flags the retired English sr-only announcement", () => {
    expect(
      hasEnglishAnnouncement(
        '<span className="sr-only"> (Facebook, opens in new tab)</span>',
      ),
    ).toBe(true);
  });

  it("leaves the Dutch announcement alone", () => {
    expect(
      hasEnglishAnnouncement(
        '<span className="sr-only"> (opent in een nieuw tabblad)</span>',
      ),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rule 12 (#2865) — a named view-model field with no reader renders nothing, silently
// ---------------------------------------------------------------------------

/**
 * The bug this exists to catch, concretely: `HOMEPAGE_PLACEHOLDER_QUERY`
 * projected `_id` and `metadata.dimensions` into
 * `MatchesSliderPlaceholderVM.highlightImage`, and `width`/`height` were
 * carried all the way through `toPlaceholderVM` — but nothing ever read
 * them, because `<FirstTeamsBlock>` renders the image with `<Image fill>`,
 * which never consumes width/height. Rule 10 could not have caught this:
 * `toPlaceholderVM` (the method) had a real caller; only two of its
 * *fields* did not. Fixed in `a60f3037` (#2505 round-3 review finding S3);
 * this rule pins the fix so the fields can't quietly grow back.
 *
 * **knip cannot do this (checked, not assumed — #2865 triage).** knip
 * v6.32.3's `--include classMembers` is rejected outright as an invalid
 * issue type — that detector does not exist in this version — and the
 * `types` detector reports an unused exported *type*, not an unread
 * *field* of one: the known instance wouldn't have appeared, because
 * `MatchesSliderPlaceholderVM` itself is very much used. The full valid
 * detector set here is `exports,nsExports,types,nsTypes,enumMembers,
 * namespaceMembers,duplicates,files,cycles` plus the dependency ones —
 * none operates at property level. Nothing installed catches this bug
 * class; this rule is what fills that specific gap.
 *
 * **Why this is a hand-list, not rule 10 one level down.** Rule 10's
 * two-signal trick (the repository's module in an import path AND the
 * function's name, both required in the same file) has
 * no analogue at the field level — `url`, `alt`, `width` are common
 * enough as field names that a site-wide `.fieldName` sweep would return
 * mostly matches that have nothing to do with this VM, and an exemption
 * list is how a guard dies (rule 10 already carries one from its first
 * week; rule 11 carries two). So this rule does not scan
 * `scannableSources` at all. Each entry below hand-names its own small
 * set of known consumer files, and a field only needs a reader *inside
 * that named set* — the same specificity rule 10 buys with two regex
 * signals, bought here instead by narrowing *where* the rule looks
 * rather than *what* it matches.
 *
 * **`fields` is derived, not hand-typed.** A hand-written field list
 * checks nothing against the interface it claims to hold accountable —
 * adding `width`/`height` back to
 * `MatchesSliderPlaceholderVM["highlightImage"]` would leave a hand list
 * green forever, which is the exact silent-pass shape this whole rule
 * exists to close. `interfaceBody`/`fieldNamesOf`/`nestedFieldBody` below
 * extract the two shapes' field names straight out of
 * `lib/repositories/homepage.repository.ts` at collection time — the same
 * "derive it, don't retype it" convention rule 10's `QUERY_FUNCTION`
 * already uses one layer up. A field added to either interface shape is
 * automatically a new `it.each` case; there is no separate list to forget
 * to update.
 *
 * **Consumers are narrowed to the one file that touches the VM type
 * itself, not every file that eventually renders it.** `<FirstTeamsBlock>`
 * never dots into `MatchesSliderPlaceholderVM` or its `highlightImage`
 * shape — it receives the already-mapped `PlaceholderState`/
 * `PlaceholderImage` from `placeholder-rule.ts` and dots into *that*
 * local, `<FirstTeamsBlock>`-owned type instead. Naming `FirstTeamsBlock.
 * tsx` as a consumer would let a transitive copy count as a reader of the
 * *original* VM: deleting `lqip` from `toPlaceholderImage`
 * (`placeholder-rule.ts`) would leave
 * `MatchesSliderPlaceholderVM["highlightImage"].lqip` genuinely unread,
 * while `FirstTeamsBlock.tsx` would still read `image.lqip` off its own
 * `PlaceholderImage` copy — a false pass. Only `placeholder-rule.ts`
 * imports `MatchesSliderPlaceholderVM` and reads its fields directly, so
 * it is the only named consumer for both groups below.
 *
 * **What this covers, named explicitly, and nothing else:**
 * `MatchesSliderPlaceholderVM` and its nested `highlightImage` shape,
 * both declared in `lib/repositories/homepage.repository.ts` — the VM
 * that produced the one confirmed instance of this bug. The other ten
 * repositories under `lib/repositories/` are **not** covered by this
 * rule. Extending coverage means adding another named entry to
 * `VM_FIELD_GROUPS` below, with its own hand-picked `consumers` — the
 * same way this one was added — never widening the search to
 * `scannableSources`.
 *
 * **What this cannot see**, named so nobody reads it as more: a field
 * read via destructuring (`const { url } = image`) rather than dotting
 * off the value — `placeholder-rule.ts` doesn't do that today, but a
 * future consumer that did would read as unread. A field read only
 * inside a Storybook story or a `.test.ts` file not named as a consumer
 * would also read as unread — deliberately: this rule's bar is "read by
 * a named production consumer," the field-level mirror of rule 10's "a
 * caller outside the repository's own test file." And, one layer up from
 * the transitive-copy fix above: a *second* file that started reading
 * `MatchesSliderPlaceholderVM` directly (not through
 * `placeholder-rule.ts`'s copy) would need adding to `consumers` by
 * hand — this rule has no way to discover a new direct consumer on its
 * own, the same bound rule 10's hand-picked `callerCandidates` boundary
 * already accepts.
 */
interface VmFieldGroup {
  /** Name used in test output only — the interface, or the inline type of
   *  one of its fields, that `fields` below belong to. */
  vmType: string;
  /** The repository file that declares `vmType` — documentation only; not
   *  itself scanned as a consumer, mirroring rule 10's own boundary. */
  declaredIn: string;
  /** Every field this rule holds accountable for `vmType`, in source
   *  order — derived from `declaredIn`'s own source, never hand-typed. */
  fields: readonly string[];
  /** The exact files known to read `vmType`'s fields directly — hand-
   *  picked, not a sweep of `scannableSources`, because field names alone
   *  (`alt`, `url`) are common enough that a wider search would return
   *  false positives unrelated to this VM (see the docblock above). */
  consumers: readonly string[];
}

/** The `{ ... }` body of `export interface <name> { ... }` inside `source`,
 *  brace-matched so a nested inline object type (`highlightImage`'s own
 *  shape) doesn't end the extraction early. Throws loudly if `name` isn't
 *  declared as expected, or if the interface's braces never balance before
 *  `source` runs out — the same "fail the file load, don't pass silently"
 *  contract rule 10's own `queryFunctionsOf` check uses, extended to cover
 *  both ways this extraction can go wrong. Without the length bound, an
 *  unterminated interface would run `i` past the end of `source` forever
 *  (`source[i]` is `undefined` there, so neither brace branch ever fires
 *  and `depth` never reaches 0) — hanging the test file instead of failing
 *  it, which reads as an unexplained CI timeout rather than a red assertion. */
const interfaceBody = (source: string, name: string): string => {
  const marker = `export interface ${name} {`;
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) {
    throw new Error(
      `${name}: expected "export interface ${name} { ... }" — the shape this rule holds accountable.`,
    );
  }
  const bodyStart = markerIndex + marker.length;
  const scan = { depth: 1, i: bodyStart };
  while (scan.depth > 0) {
    if (scan.i >= source.length) {
      throw new Error(
        `${name}: unterminated interface — its opening "{" never finds a matching "}" before the file ends.`,
      );
    }
    if (source[scan.i] === "{") scan.depth++;
    else if (source[scan.i] === "}") scan.depth--;
    scan.i++;
  }
  return source.slice(bodyStart, scan.i - 1);
};

/** Every field name declared directly inside an interface `body` — a
 *  single-level inline object type value (e.g. `highlightImage?: { ... }`)
 *  is stripped first, so its own fields aren't picked up as top-level
 *  fields of the outer interface. */
const fieldNamesOf = (body: string): string[] => {
  const topLevelOnly = body.replace(/\{[^{}]*\}/g, "");
  return [...topLevelOnly.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]!);
};

/** The inline object-type body of one field inside an interface `body`
 *  (e.g. `highlightImage`'s own `{ alt: string; url: string; ... }`).
 *  Throws loudly if `field` isn't declared as an inline object — the same
 *  contract `interfaceBody` uses. */
const nestedFieldBody = (body: string, field: string): string => {
  const match = new RegExp(`\\b${field}\\??:\\s*\\{([^{}]*)\\}`).exec(body);
  if (!match) {
    throw new Error(
      `${field}: expected an inline object type ("${field}?: { ... }") — the shape this rule holds accountable.`,
    );
  }
  return match[1]!;
};

const HOMEPAGE_REPOSITORY_FILE = "lib/repositories/homepage.repository.ts";
const homepageRepositorySource = code.get(HOMEPAGE_REPOSITORY_FILE)!;
const placeholderVmBody = interfaceBody(
  homepageRepositorySource,
  "MatchesSliderPlaceholderVM",
);
const highlightImageBody = nestedFieldBody(placeholderVmBody, "highlightImage");

/** The one file that imports `MatchesSliderPlaceholderVM` and reads its
 *  fields directly — see the docblock's "consumers are narrowed" section
 *  for why `FirstTeamsBlock.tsx` is deliberately not also named here. */
const PLACEHOLDER_VM_CONSUMERS = [
  "components/home/FirstTeamsBlock/placeholder-rule.ts",
] as const;

const VM_FIELD_GROUPS: readonly VmFieldGroup[] = [
  {
    vmType: "MatchesSliderPlaceholderVM",
    declaredIn: HOMEPAGE_REPOSITORY_FILE,
    fields: fieldNamesOf(placeholderVmBody),
    consumers: PLACEHOLDER_VM_CONSUMERS,
  },
  {
    vmType: 'MatchesSliderPlaceholderVM["highlightImage"]',
    declaredIn: HOMEPAGE_REPOSITORY_FILE,
    fields: fieldNamesOf(highlightImageBody),
    consumers: PLACEHOLDER_VM_CONSUMERS,
  },
];

/** True when `field` is dotted off *something* (`.field`, including through
 *  optional chaining — `?.field` still contains a literal `.field`) inside
 *  `source`. A bare word boundary, so `.urlMobile` does not count as a
 *  reader of `url`. */
const hasFieldAccess = (source: string, field: string): boolean => {
  return new RegExp(`\\.${field}\\b`).test(source);
};

/** True when at least one of `consumers` reads `field` — see the docblock's
 *  "why this is a hand-list" paragraph for why the search is scoped to a
 *  named file set rather than the whole tree. */
const fieldHasReader = (
  field: string,
  consumers: readonly string[],
): boolean => {
  return consumers.some((relPath) => hasFieldAccess(code.get(relPath)!, field));
};

describe("a named view-model field with no reader renders nothing, silently (#2865)", () => {
  const namedConsumers = [
    ...new Set(VM_FIELD_GROUPS.flatMap((group) => group.consumers)),
  ];
  it.each(namedConsumers)(
    "%s is a real file in the scanned tree",
    (relPath) => {
      expect(scannableSources).toContain(relPath);
    },
  );

  const cases = VM_FIELD_GROUPS.flatMap((group) =>
    group.fields.map(
      (field) => [group.vmType, field, group.consumers] as const,
    ),
  );
  it.each(cases)(
    "%s.%s has at least one reader among its named consumer files",
    (_vmType, field, consumers) => {
      expect(fieldHasReader(field, consumers)).toBe(true);
    },
  );
});

/**
 * `fields` is derived (see the docblock above), so this section doesn't
 * re-run the derivation against the live tree the way rules 5/9/10 pin
 * theirs — instead it pins the two claims a derived list can still get
 * silently wrong: that the two covered shapes are still exactly the ones
 * named, and that the extraction/detector functions still do what they
 * claim on synthetic input, the same way rule 10's and rule 11's own
 * self-tests exercise `callsQueryFunction`/`hasExternalArrowGlyph` rather
 * than only the real tree.
 */
describe("rule 12 catches what it claims to (#2865)", () => {
  it("covers exactly the VM shapes named above, and nothing else", () => {
    expect(VM_FIELD_GROUPS.map((g) => g.vmType)).toEqual([
      "MatchesSliderPlaceholderVM",
      'MatchesSliderPlaceholderVM["highlightImage"]',
    ]);
  });

  it("both entries' fields are the inline shapes this rule expects, pinned against the declaration itself", () => {
    expect(VM_FIELD_GROUPS[0]!.fields).toEqual([
      "nextSeasonKickoff",
      "announcementText",
      "announcementHref",
      "highlightImage",
    ]);
    expect(VM_FIELD_GROUPS[1]!.fields).toEqual(["alt", "url", "lqip"]);
  });

  it("extracts top-level interface fields, skipping a nested inline object's own fields", () => {
    const body = interfaceBody(
      `export interface Foo {
        a?: string;
        nested?: {
          x: string;
          y?: number;
        };
        b?: string;
      }`,
      "Foo",
    );
    expect(fieldNamesOf(body)).toEqual(["a", "nested", "b"]);
  });

  it("extracts a nested inline object's own fields", () => {
    const body = interfaceBody(
      `export interface Foo {
        nested?: {
          x: string;
          y?: number;
        };
      }`,
      "Foo",
    );
    expect(fieldNamesOf(nestedFieldBody(body, "nested"))).toEqual(["x", "y"]);
  });

  it("throws when the named interface isn't declared as expected", () => {
    expect(() => interfaceBody("export interface Bar {}", "Foo")).toThrow();
  });

  it("throws instead of hanging on an unterminated interface", () => {
    expect(() => interfaceBody("export interface Foo {", "Foo")).toThrow();
  });

  it("throws when the named field isn't declared as an inline object", () => {
    expect(() => nestedFieldBody("flat?: string;", "flat")).toThrow();
  });

  it("matches a field dotted off a plain reference", () => {
    expect(hasFieldAccess("const x = image.url;", "url")).toBe(true);
  });

  it("matches a field dotted off an optional-chained reference", () => {
    expect(
      hasFieldAccess("placeholder?.announcementText", "announcementText"),
    ).toBe(true);
  });

  it("does not match the field name when it only appears undotted elsewhere", () => {
    expect(hasFieldAccess("const url = buildUrl();", "url")).toBe(false);
  });

  it("does not match a longer field name that merely starts with the same prefix", () => {
    expect(hasFieldAccess("image.urlMobile", "url")).toBe(false);
  });

  it("flags a field with no reader anywhere in its named consumers", () => {
    expect(fieldHasReader("bogusUnreadField", PLACEHOLDER_VM_CONSUMERS)).toBe(
      false,
    );
  });

  it("reproduces #2505's own regression against the declaration, not the consumers' text: width/height are not declared fields of the highlightImage shape today", () => {
    const highlightImageGroup = VM_FIELD_GROUPS.find(
      (g) => g.vmType === 'MatchesSliderPlaceholderVM["highlightImage"]',
    )!;
    expect(highlightImageGroup.fields).not.toContain("width");
    expect(highlightImageGroup.fields).not.toContain("height");
  });
});

// ---------------------------------------------------------------------------
// Rule 13 (#2877) — the up-link's own top air is not doubled by its container
// ---------------------------------------------------------------------------

/**
 * #2877 moved the up-link chip's top air off every route and onto the chip
 * itself (`<UpLink tone="ink">`'s own `mt-12 lg:mt-16`). #2570 had mounted the
 * chip inside whatever container each route already had, and the padding
 * drifted across four undocumented values in a single day (#2877's own
 * decision comment) — the same failure mode Rule 9 exists for, one line
 * higher up the page. Closing the door #2570 came through, not just cleaning
 * up what walked through it once, is what makes this a rule rather than a
 * one-off tidy-up.
 *
 * Two call shapes, reusing Rule 9's own vocabulary for them
 * (`UP_LINK_TAG_HREF` / `UP_LINK_PROP_HREF`), but scanned per file rather
 * than per bundle: unlike Rule 9, which must resolve an up-link's *target*
 * across a page/component split to compare it against the page's own
 * breadcrumb trail, this rule only needs to know whether a padded container
 * sits in the *same* file as the chip it hosts — and in every real instance
 * on this tree, it does, because the container and the chip are always
 * written in the same JSX return.
 *
 * **What "enclosing container" means here.** Not the nearest JSX parent of
 * any kind — the nearest STILL-OPEN ancestor element at the point the
 * up-link occurrence starts, found by walking every tag in the file in
 * document order and tracking a simple open/close stack (a self-closing tag
 * never pushes). For a literal `<UpLink href=… />` this is whatever element
 * wraps the chip. For `upLink={{ href: …, … }}` passed to `<PageHero>`, the
 * match sits *inside* that component's own still-open opening tag — which
 * this scan has not finished reading yet, so it is not yet on the stack —
 * so the stack's top at that point is `<PageHero>`'s own wrapping element
 * instead. That is exactly the container this rule needs to check: a route
 * never sees `<PageHero>`'s internals, only what it wraps `<PageHero>` in.
 *
 * **`<PageHero>` and `<PageHeroSkeleton>` are excluded as files, not
 * matched-and-exempted.** Both render `<UpLink tone="cream">` internally for
 * the `band`/`dark` register, inside a `<PageContainer>` that legitimately
 * carries `py-14 sm:py-20` — the dark band's own air, locked by #2426/#2442
 * and left pixel-unchanged by #2877's own AC ("the ten `PageHero` routes
 * that render the chip inside the dark band are pixel-unchanged"). That
 * composition is the shared machinery this rule protects *callers* from
 * re-inventing, not a caller itself: a route passes `upLink={…}` to
 * `<PageHero>` and never writes this internal wrapping, so it cannot
 * re-introduce the fault the rule exists to catch. Rule 9 makes the same
 * kind of judgement call when it drops barrels rather than following them.
 *
 * **No caller-level exemption.** `/club/ultras` (`UltrasHero.tsx`) held
 * the only one, for its dark poster band's `py-24 sm:py-32`; its cream
 * opening no longer pads above the chip, so every route is scanned.
 */
const UP_LINK_JSX_TAG = /<\/?([A-Za-z][\w.]*)\b([^>]*)>/g;
const UP_LINK_SITE = /<UpLink\b|\bupLink=\{/g;
/** Non-global twin of `UP_LINK_SITE`, for a stateless presence check. */
const UP_LINK_SITE_TEST = /<UpLink\b|\bupLink=\{/;

/**
 * Every still-open JSX ancestor's own attribute text at `matchIndex` in
 * `source`, outermost first — empty when the up-link is the outermost thing
 * the file renders. **Every** ancestor, not just the nearest one: a route
 * that wraps the chip in an intermediate element with no `className` of its
 * own (a bare `<div>`, say) still has the *outer* container's padding
 * sitting directly above the chip, and checking only the innermost ancestor
 * would walk straight past it (#2877 review round 3 — six of this ticket's
 * own routes render the chip through exactly one such wrapper).
 */
const enclosingAncestorAttrs = (
  source: string,
  matchIndex: number,
): string[] => {
  const stack: { name: string; attrs: string }[] = [];
  for (const tag of source.matchAll(UP_LINK_JSX_TAG)) {
    if (tag.index >= matchIndex) break;
    const [full, name, attrs] = tag;
    if (full!.startsWith("</")) {
      if (stack.at(-1)?.name === name) stack.pop();
    } else if (!full!.endsWith("/>")) {
      stack.push({ name: name!, attrs: attrs! });
    }
  }
  return stack.map((frame) => frame.attrs);
};

/** A Tailwind class token — an optional `variant:` chain, then `pt-`/`py-`.
 *  Matches `pt-12`, `lg:pt-16`, `sm:py-16` — not `pb-12` or `pt-2` used as
 *  part of a longer, unrelated utility name (the leading boundary is a
 *  Tailwind class separator: start-of-string or whitespace). */
const PADS_TOP = /(?:^|\s)(?:[\w-]+:)*(?:pt|py)-/;

/** Every up-link occurrence in `source` where ANY enclosing ancestor's
 *  `className` carries `pt-*`/`py-*` — the match index of each violation.
 *  Checks the whole ancestor chain, not just the nearest element, so a
 *  padded container one wrapper removed from the chip still counts. */
const enclosingPaddingViolations = (source: string): number[] => {
  const violations: number[] = [];
  for (const m of source.matchAll(UP_LINK_SITE)) {
    const padded = enclosingAncestorAttrs(source, m.index).some((attrs) => {
      const classNameMatch = /className="([^"]*)"/.exec(attrs);
      return classNameMatch && PADS_TOP.test(classNameMatch[1]!);
    });
    if (padded) violations.push(m.index);
  }
  return violations;
};

/** The shared opening's own defining files — excluded as files (see the
 *  docblock above), not matched-and-exempted. */
const UP_LINK_PADDING_DEFINING_FILES = new Set([
  "components/layout/PageHero/PageHero.tsx",
  "components/layout/PageHero/PageHeroSkeleton.tsx",
]);

/** Every production file that renders an up-link at all, minus the defining
 *  files. */
const upLinkSiteFiles = productionSources.filter(
  (relPath) =>
    !UP_LINK_PADDING_DEFINING_FILES.has(relPath) &&
    UP_LINK_SITE_TEST.test(code.get(relPath)!),
);

describe("the up-link's top air is not doubled by its own container (#2877)", () => {
  it.each(upLinkSiteFiles)(
    "%s — no pt-*/py-* on the up-link's enclosing container",
    (relPath) => {
      expect(enclosingPaddingViolations(code.get(relPath)!)).toEqual([]);
    },
  );
});

describe("rule 13 catches what it claims to (#2877)", () => {
  it("flags a literal <UpLink> wrapped in a container with pt-*", () => {
    const source = `
      <PageContainer className="pt-12 lg:pt-16">
        <UpLink href="/nieuws" label="Nieuws" />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toHaveLength(1);
  });

  it("flags upLink={{ ... }} passed to <PageHero> wrapped in a container with py-*", () => {
    const source = `
      <PageContainer className="py-12 sm:py-16">
        <PageHero headline="X" upLink={{ href: "/club", label: "De club" }} />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toHaveLength(1);
  });

  it("does not flag a container that carries only bottom padding", () => {
    const source = `
      <PageContainer className="pb-12 lg:pb-16">
        <UpLink href="/nieuws" label="Nieuws" />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toEqual([]);
  });

  it("does not flag a container with no className at all", () => {
    const source = `
      <PageContainer>
        <UpLink href="/nieuws" label="Nieuws" />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toEqual([]);
  });

  it("does not flag a bare div class that merely contains 'pt-' as a substring of a longer utility", () => {
    // Guards the word-boundary in PADS_TOP — a hypothetical utility name
    // that merely starts with the same two letters must not false-positive.
    const source = `
      <div className="optional-pt-note">
        <UpLink href="/nieuws" label="Nieuws" />
      </div>
    `;
    expect(enclosingPaddingViolations(source)).toEqual([]);
  });

  it("resolves through a self-closing <PageHero> tag to the real outer container", () => {
    // <PageHero upLink={…} /> is one complete, self-closing match — it never
    // gets pushed onto the ancestor stack itself, so <PageContainer> is the
    // only (and correctly still-open) ancestor at the `upLink=` position.
    const source = `<PageContainer className="pt-8"><PageHero upLink={{ href: "/a", label: "A" }} /></PageContainer>`;
    const upLinkIndex = source.indexOf("upLink=");
    expect(
      enclosingAncestorAttrs(source, upLinkIndex).some((attrs) =>
        attrs.includes('className="pt-8"'),
      ),
    ).toBe(true);
  });

  it("counts every violation in a file with more than one occurrence", () => {
    const source = `
      <PageContainer className="pt-8">
        <UpLink href="/a" label="A" />
      </PageContainer>
      <PageContainer className="py-8">
        <UpLink href="/b" label="B" />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toHaveLength(2);
  });

  it("does not walk past a closed container into an outer one that would otherwise have flagged it", () => {
    // The inner <div> (no className) closes before <UpLink> — its own
    // still-open ancestor at that point is the outer <PageContainer>, whose
    // pt-8 padding IS what a route would need to give up, so this case
    // stays a violation (it is not a false negative to guard against; the
    // point is that stack-popping on </div> is exercised at all).
    const source = `
      <PageContainer className="pt-8">
        <div></div>
        <UpLink href="/a" label="A" />
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toHaveLength(1);
  });

  it("flags padding on an OUTER ancestor even through an unrelated intermediate wrapper (#2877 review round 3)", () => {
    // The nearest ancestor is the bare <div> — no className, no violation if
    // only the innermost ancestor were checked. The outer <PageContainer>'s
    // pt-12 lg:pt-16 is still exactly the double-air fault this rule exists
    // to catch: the wrapper does not neutralise it.
    const source = `
      <PageContainer className="pt-12 lg:pt-16">
        <div>
          <UpLink href="/a" label="A" />
        </div>
      </PageContainer>
    `;
    expect(enclosingPaddingViolations(source)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Rule 14 (#3027) — <MatchStripSlot /> mounts in a layout, never a page
// ---------------------------------------------------------------------------

/**
 * A `loading.tsx` wraps its segment's page but not its segment's layout, so a
 * slot mounted from a layout stays on screen — with its real data — while the
 * page below it loads. A slot mounted inline in a `page.tsx` does not: its
 * `loading.tsx` then has to draw a stand-in, and no stand-in can know the
 * strip's height before the fetch (zero rows, one, or two stacked on mobile),
 * so the page jumped on resolve (#3023 drew one, #3027 removed the need).
 *
 * `(landing)/layout.tsx` covers the landing group; the three bespoke detail
 * routes each mount it from their own same-segment layout (`ploegen/[slug]`
 * from `(detail)/`, so its `wedstrijden` sibling stays strip-less). The list
 * is pinned by name: a fifth mount is a decision to make here, not a drift.
 * Source-level on purpose — `code` strips comments, so only real JSX counts.
 */
const MATCH_STRIP_SLOT_JSX = /<MatchStripSlot\b/;
const MATCH_STRIP_SKELETON_JSX = /<MatchStripSkeleton\b/;

const filesMatching = (fileRe: RegExp, jsxRe: RegExp): string[] =>
  productionSources
    .filter((relPath) => fileRe.test(relPath) && jsxRe.test(code.get(relPath)!))
    .sort();

describe("<MatchStripSlot /> mounts in a layout, never a page (#3027)", () => {
  it("mounts from exactly these layouts", () => {
    expect(filesMatching(/\.tsx$/, MATCH_STRIP_SLOT_JSX)).toEqual(
      [
        "app/(landing)/layout.tsx",
        "app/(main)/ploegen/[slug]/(detail)/layout.tsx",
        "app/(main)/spelers/[slug]/layout.tsx",
        "app/(main)/wedstrijd/[matchId]/layout.tsx",
      ].sort(),
    );
  });

  it.each(filesMatching(/\.tsx$/, MATCH_STRIP_SLOT_JSX))(
    "%s — renders the strip above {children}",
    (relPath) => {
      const source = code.get(relPath)!;
      const slot = MATCH_STRIP_SLOT_JSX.exec(source)!.index;
      const children = source.indexOf("{children}");
      expect(children, `${relPath}: no {children}`).toBeGreaterThan(-1);
      expect(slot).toBeLessThan(children);
    },
  );

  it("leaves no loading.tsx drawing a stand-in for it", () => {
    expect(MATCH_STRIP_SKELETON_JSX.test("<MatchStripSkeleton />")).toBe(true);
    expect(
      filesMatching(/(^|\/)loading\.tsx$/, MATCH_STRIP_SKELETON_JSX),
    ).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Rule 15 (#3023) — /wedstrijd/[matchId]'s loading hero container matches the
// page's, derived from source rather than hardcoded
// ---------------------------------------------------------------------------

/**
 * #3023 also closed a same-file mismatch on this one route: the loading
 * container carried `bg-cream-soft pb-8`, the page's carried neither the
 * field colour nor that padding value (`pb-12 lg:pb-16`). A test that
 * hardcodes those literal tokens passes forever even after the page's own
 * value changes next — reading `page.tsx` itself, every run, is what a
 * review round 2 finding on this exact PR asked for, so the guard cannot go
 * stale the way the docblock comment it replaced did.
 *
 * Not folded into Rule 13's ancestor walk: Rule 13 catches *doubled* top air
 * from any `pt-*`/`py-*` anywhere in the ancestor chain above an up-link.
 * This is a narrower, stricter claim — the hero container's own `className`
 * matches its counterpart file byte-for-byte, `bg-*` included — and only
 * `/wedstrijd/[matchId]` has ever had this particular fault, so it is not
 * generalised to a whole-tree scan the way Rule 14 is.
 *
 * The extractor is tolerant of `as="section"` being present (`loading.tsx`)
 * or absent (`page.tsx` — a plain `<div>`, `<PageContainer>`'s default):
 * that element-type difference is deliberate (#3023 review round 2, finding
 * 5) and not what this rule checks.
 */
const WEDSTRIJD_PAGE = "app/(main)/wedstrijd/[matchId]/view.tsx";
const WEDSTRIJD_LOADING = "app/(main)/wedstrijd/[matchId]/loading.tsx";

/** The `className` of the first `<PageContainer>` that wraps a hero
 *  `<UpLink>` in `source` — empty string when the container carries no
 *  `className` attribute at all, matching `enclosingPaddingViolations`'
 *  own shape (operates on source text directly, so a self-test can call it
 *  with a synthetic snippet instead of duplicating the regex). */
const extractHeroContainerClassName = (source: string): string => {
  const span = /<PageContainer\b[^>]*>[\s\S]*?<UpLink\b/.exec(source);
  if (!span) {
    throw new Error("no <PageContainer> found wrapping <UpLink>");
  }
  return /className="([^"]*)"/.exec(span[0])?.[1] ?? "";
};

/** `extractHeroContainerClassName`, reading straight from `code`. */
const heroContainerClassName = (relPath: string): string =>
  extractHeroContainerClassName(code.get(relPath)!);

describe("wedstrijd loading hero container matches the page's exactly (#3023)", () => {
  it("carries the identical className the page's hero container carries", () => {
    expect(heroContainerClassName(WEDSTRIJD_LOADING)).toBe(
      heroContainerClassName(WEDSTRIJD_PAGE),
    );
  });
});

describe("rule 15 catches what it claims to (#3023)", () => {
  it("extracts a container's className up to, not including, the up-link's own", () => {
    // A regex bug that kept matching past <UpLink> would instead pick up its
    // own className ("mb-6") — asserting the hero's is what's returned
    // catches that class of mistake.
    const source = `<PageContainer className="pb-12 lg:pb-16"><UpLink href="/a" label="A" className="mb-6" /></PageContainer>`;
    expect(extractHeroContainerClassName(source)).toBe("pb-12 lg:pb-16");
  });

  it('tolerates as="section" on one side and its absence on the other', () => {
    const loading = `<PageContainer as="section" className="pb-12 lg:pb-16"><UpLink href="/a" label="A" /></PageContainer>`;
    const page = `<PageContainer className="pb-12 lg:pb-16"><UpLink href="/a" label="A" /></PageContainer>`;
    expect(extractHeroContainerClassName(loading)).toBe(
      extractHeroContainerClassName(page),
    );
  });

  it("returns empty string for a container with no className at all", () => {
    const source = `<PageContainer><UpLink href="/a" label="A" /></PageContainer>`;
    expect(extractHeroContainerClassName(source)).toBe("");
  });

  it("would fail on a real drift — bg-cream-soft/pb-8 reintroduced on loading only", () => {
    const loading = `<PageContainer as="section" className="bg-cream-soft pb-8"><UpLink href="/a" label="A" /></PageContainer>`;
    const page = `<PageContainer className="pb-12 lg:pb-16"><UpLink href="/a" label="A" /></PageContainer>`;
    expect(extractHeroContainerClassName(loading)).not.toBe(
      extractHeroContainerClassName(page),
    );
  });
});

// ---------------------------------------------------------------------------
// Rule 16 (#2571) — every section pads both sides with the one spacing value
// ---------------------------------------------------------------------------

/**
 * #2479's decision: the site was not one rhythm but seven house styles —
 * `py-8 sm:py-12` · `py-10 sm:py-14` · `py-10 md:py-14` · `py-12 sm:py-16` ·
 * `py-12 md:py-16` · `py-12 lg:py-16` · `py-14 sm:py-20` · `py-16 md:py-20` ·
 * `py-16 lg:py-24` · `py-24 sm:py-32` — each internally coherent, none
 * agreeing with any other, and the same 48→64px step firing at `sm:`, `md:`
 * *and* `lg:` depending which route happened to write it. The resolution:
 * every section pads **both** sides with exactly `py-12 sm:py-16` (#3306 amends this: a side that touches a seam gives back one step, see rule 16's seam half below) — a
 * literal class string at every site, no new utility or primitive (that is
 * the enforcement shape #2601 and #2578 already proved out in this file, and
 * it is deliberately not abstracted).
 *
 * **Why a pinned site list, not a tree-wide scan.** Rule 9's own boundary
 * note applies again here: `py-12`/`sm:py-16` are common enough tokens that
 * a blind sweep would return false positives (a card, a button, a table
 * cell can legitimately carry unrelated `py-*`) and false negatives (a
 * section that pads only one side, or uses no `py-*` at all today — see
 * `/club/geschiedenis` below) that a token search can't see either way.
 * Rule 12 draws the same conclusion for the same reason: a named allowlist,
 * each entry counted, no fewer and no more (rule 8's "pinned to the exact
 * declaration" shape) — a file that quietly loses a site, or that never
 * actually needed migrating (a hero, a card, a homepage-only band excluded
 * by #2402), is both structurally impossible to represent as "still passes
 * this rule."
 *
 * **What counts as a site, and what doesn't.** Walked against the render,
 * matching #2479's own method:
 *
 * - **Excluded, by the decision itself:** the 28 `loading.tsx` files
 *   (#2432), empty states and spinners (#2427 — `EmptyState`/`Spinner`
 *   slots inside `/ploegen/[slug]`'s competitive block and `/zoeken`'s
 *   loading branch), page openings and heroes (#2426 — every `<PageHero>`/
 *   `<PageHeroSkeleton>` band, plus every container whose first child chain
 *   reaches an `<UpLink>`, per #3022's ruling on this issue), `ErrorState`
 *   (#2433), the homepage + `SiteFooter` + `SectionStack` (#2402 — including
 *   every homepage-only component: `FeaturedEventBand`, `UpcomingMatches`,
 *   `BannerSlot`, `ClubshopBanner`), and `/share` + `/scheurkalender`.
 *   `UpcomingMatches` also renders on `/kalender` since #3430, reused as-is
 *   with its homepage band padding; that page's own two containers are pinned
 *   below.
 * - **Excluded, re-verified against today's render, not the issue's filing-
 *   time chart:** `/darts` and `/tegenstander/[clubId]` — both compose their
 *   whole body inside one hero-owned container using `mt-*`/`my-*` margins
 *   between bare `<section>`s, never a second independently-padded
 *   `PageContainer`; `/club/word-lid` — `<MembershipForm>` sits inside the
 *   same `<PageContainer width="prose">` as its `<PageHero>`, no separate
 *   body section exists to migrate. `RelatedRow` (the onward-navigation row
 *   every detail page ends on) keeps its own deliberately asymmetric
 *   `pt-8 pb-16 lg:pt-10 lg:pb-24` (ART-1, #2237) — locked, documented,
 *   predates and is untouched by this decision.
 * - **A genuine new site, not a value migration:** `/club/geschiedenis`'s
 *   `TimelineContent` `<PageContainer>` (`HistoryContent.tsx`) carried NO
 *   `py-*` at all before this ticket — a real gap `git grep`-ing existing
 *   `py-*` values could never surface, since there was no value to find.
 * - **A merge, not a per-site value swap:** `/kalender`'s `pt-10` opening +
 *   `py-10` listing — two containers, same `bg-cream`, zero gap between them
 *   — collapse into the one `<PageHero>` + `<CalendarWidget>` container
 *   `/evenementen` and `/galerij` already modelled (both merged by #2555 when
 *   it moved onto `PageHero register="minimal"`, and already carry the
 *   target value untouched by this ticket).
 *
 * **What this cannot see**, named so nobody reads it as more:
 *
 * - **A future section that never makes this list.** The bar here is "every
 *   named site still carries the value," not "every section anywhere in the
 *   tree does" — the same limit rule 12's `VM_FIELD_GROUPS` accepts for the
 *   same false-positive reason. A route added after this ticket needs its
 *   own entry added by hand.
 * - **Same-colour stacking (#2479 rule 3).** Whether two adjacent sections
 *   of the same background take a seam is a render judgement — colour and
 *   adjacency aren't in the source text this file scans — so it stays a
 *   manual check, done once per route at migration time (recorded in this
 *   ticket's PR body), not a standing rule here. `BestuurPage.tsx` is the
 *   one case this migration itself created: its description was `pt-12`
 *   only, so padding both sides (rule 1) would have doubled the gap between
 *   it and the members section below into a new violation with no seam —
 *   merged into one section instead (review finding 1) rather than left for
 *   a human to catch on the next pass.
 *
 * A **second, tree-wide check** below closes most of the first bullet's gap
 * — it can't tell a *new* section from any other `py-*` use, but it can tell
 * a *retired* one apart from everything else, because the eight retired
 * pairs are specific enough that nothing legitimate collides with them
 * (verified empirically: zero false positives across the whole tree at the
 * point this rule was added).
 */
const SECTION_SPACING_BASE = "py-12";
const SECTION_SPACING_VARIANT = "sm:py-16";

/** Whole-class match for one class string: not preceded or followed by a
 *  class-name character (word, `:` or `-`). `\b` is not enough — `:` and `-`
 *  are non-word characters, so `\bpt-12\b` would match inside `sm:pt-12` or
 *  `md:pb-10`'s tail. This way `py-12` never matches inside `py-120` or a
 *  variant-prefixed `lg:py-12`, and `sm:py-16` is matched as a whole. */
const classToken = (token: string): RegExp => {
  return new RegExp(`(?<![\\w:-])${token}(?![\\w-])`);
};

const sectionSpacingBaseToken = classToken(SECTION_SPACING_BASE);
const sectionSpacingVariantToken = classToken(SECTION_SPACING_VARIANT);

/**
 * One "site" per source line carrying both tokens. Tailwind's own canonical
 * sort (prettier-plugin-tailwindcss) keeps every base utility of an element
 * — `py-12` included — together before its `sm:`-prefixed variants, so an
 * unrelated intervening base class (`text-center`, `bg-cream`, `flex-1`)
 * never pushes the two tokens onto different lines; two independent
 * elements sharing a token pair across two different lines is exactly what
 * this per-line scan is built to tell apart. `code.get(file)` — the
 * comment-stripped, string-preserved map every other rule in this file
 * reads — is what's passed in, so a docblock mentioning both tokens in
 * prose (this rule's own, for instance) is already blanked before it gets
 * here.
 */
const sectionSpacingOccurrences = (source: string): number => {
  return source
    .split("\n")
    .filter(
      (line) =>
        sectionSpacingBaseToken.test(line) &&
        sectionSpacingVariantToken.test(line),
    ).length;
};

/**
 * Every site this ticket's own walk found, file → exact count. Nine files
 * already carried the value before this ticket (`git grep -n "py-12
 * sm:py-16"` finds eight of them contiguously; `CtaBand.tsx`'s own
 * `"py-12 text-center sm:py-16"` is the ninth — prettier's sort still lands
 * both tokens on `CtaBand`'s one class-string line, just not touching).
 * Every other entry is a real edit this ticket makes: a value migrated off
 * one of the eight retired pairs, `/kalender`'s two containers merged into
 * one, or (`HistoryContent.tsx`) a `py-*` value added where none stood
 * before.
 */
const SECTION_SPACING_SITES: Record<string, number> = {
  // Already compliant — untouched by this ticket.
  "app/(landing)/jeugd/(index)/view.tsx": 1,
  "app/(main)/club/ultras/page.tsx": 1,
  "app/(main)/evenementen/(index)/view.tsx": 1,
  "app/(main)/galerij/(index)/view.tsx": 1,
  "app/(main)/inhoud/view.tsx": 1,
  "app/(main)/ploegen/(index)/view.tsx": 1,
  "app/(main)/privacy/page.tsx": 1,
  "components/club/SiteContents/SiteContents.tsx": 1,
  "components/design-system/CtaBand/CtaBand.tsx": 1,
  // Migrated by this ticket. (#3335 and #3336 moved the sites that touch a
  // seam to `SEAM_SPACING_SITES` below: `hulp`, `ContactPage`, `BestuurPage`,
  // the `/club` index, `SponsorsPage` and the team page no longer carry the
  // plain pair.)
  // Merged from two containers by #2571, split again around the agenda band
  // by #3430: hero container + calendar container.
  "app/(main)/kalender/view.tsx": 2,
  "components/match/MatchStandingsSection/MatchStandingsSection.tsx": 1,
  "components/match/MatchEventsSection/MatchEventsSection.tsx": 1,
  "components/match/MatchLineupSection/MatchLineupSection.tsx": 1,
  "components/search/SearchInterface.tsx": 1,
  "components/sponsors/SponsorsBlock/SponsorsBlock.tsx": 1,
  "components/staff/StaffRoles/StaffRoles.tsx": 1,
  "components/article/ArticleBody/ArticleBody.tsx": 1,
  "components/player/QuotesBlock/QuotesBlock.tsx": 1,
  "components/player/BioBlock/BioBlock.tsx": 1,
  "app/(main)/club/geschiedenis/HistoryContent.tsx": 1, // new — carried no py-* before
};

describe("every section pads both sides with the one spacing value (#2571)", () => {
  it.each(Object.entries(SECTION_SPACING_SITES))(
    "%s — carries py-12 sm:py-16 exactly %i time(s)",
    (relPath, count) => {
      expect(scannableSources).toContain(relPath);
      expect(sectionSpacingOccurrences(code.get(relPath)!)).toBe(count);
    },
  );
});

/**
 * Rule 16, seam half (#3306 / #3335) — a section side that touches a
 * `<StripedSeam>` (or sits above a `<CtaBand>`) gives back one step: `pt-10
 * sm:pt-14` / `pb-10 sm:pb-14` instead of `pt-12 sm:pt-16` / `pb-12 sm:pb-16`.
 * A seam directly under a page hero or a sticky section nav is an opening
 * (#2426) and keeps the plain step on that side. A page that has no seam
 * keeps `py-12 sm:py-16` and stays in `SECTION_SPACING_SITES` above.
 *
 * The four shapes a line can carry, as whole tokens (the same per-line
 * scan `sectionSpacingOccurrences` uses). A line is classified by the
 * largest shape it carries in full, so `below` never also counts as
 * `bottom`:
 *
 * - `both`   — seam above and below.
 * - `below`  — plain top (opening or page edge), seam below.
 * - `above`  — seam above, plain bottom.
 * - `bottom` — an override on a component that owns its own padding
 *   (`<ArticleBody>`), where only the bottom touches a seam.
 */
const SEAM_SPACING_SHAPES = {
  both: ["py-10", "sm:py-14"],
  below: ["pt-12", "pb-10", "sm:pt-16", "sm:pb-14"],
  above: ["pt-10", "pb-12", "sm:pt-14", "sm:pb-16"],
  bottom: ["pb-10", "sm:pb-14"],
} as const;

type SeamSpacingShape = keyof typeof SEAM_SPACING_SHAPES;

/** Each shape's token regexes, compiled once, largest shape first so a line
 *  is classified by the most specific shape it carries in full. */
const SEAM_SPACING_MATCHERS = (
  Object.entries(SEAM_SPACING_SHAPES) as [SeamSpacingShape, readonly string[]][]
)
  .map(([shape, tokens]) => ({ shape, tokens: tokens.map(classToken) }))
  .sort((a, b) => b.tokens.length - a.tokens.length);

const seamSpacingShapes = (
  source: string,
): Record<SeamSpacingShape, number> => {
  const counts: Record<SeamSpacingShape, number> = {
    both: 0,
    below: 0,
    above: 0,
    bottom: 0,
  };
  for (const line of source.split("\n")) {
    const carried = SEAM_SPACING_MATCHERS.find(({ tokens }) =>
      tokens.every((token) => token.test(line)),
    );
    if (carried) counts[carried.shape] += 1;
  }
  return counts;
};

/**
 * Every file whose sections touch a seam, with the exact number of lines of
 * each shape. Walked against the render on 2026-10-01 (#3335) and 2026-10-02
 * (#3336).
 */
const SEAM_SPACING_SITES: Record<
  string,
  Partial<Record<SeamSpacingShape, number>>
> = {
  // hero → seam → hub (top opening) → seam → mission → seam → contact.
  "app/(main)/club/(index)/page.tsx": { below: 1, both: 1, above: 1 },
  // hero → seam → details (top opening) → seam → grid → seam → venue.
  "components/club/ContactPage/ContactPage.tsx": {
    below: 1,
    both: 1,
    above: 1,
  },
  // hero → seam → members (top opening) → <BoardCtaBand>.
  "components/club/BestuurPage/BestuurPage.tsx": { below: 1 },
  // sticky nav → hero + finder + directory (top opening) → <CtaBand>.
  "app/(main)/hulp/view.tsx": { below: 1 },
  // hero + tiers (top opening) → seam → <PackageExplainer> → <SponsorCtaBand>.
  "components/sponsors/SponsorsPage/SponsorsPage.tsx": { below: 1 },
  // seam above, <SponsorCtaBand>'s seam below.
  "components/sponsors/PackageExplainer/PackageExplainer.tsx": { both: 1 },
  // hero → seam → <ArticleBody> → <CtaBand> (membership page only).
  "app/(main)/club/[slug]/view.tsx": { bottom: 1 },
  // hero → nav → seam → klassement | status line | ranking notice (top
  // opening, three branches) → seam → wedstrijden / spelers / staf (both) →
  // seam → info (above, or both when the youth CTA follows) → seam → youth CTA
  // (above; a bare colour change into the sponsors follows).
  "app/(main)/ploegen/[slug]/(detail)/view.tsx": {
    below: 3,
    both: 4,
    above: 2,
  },
  // hero → seam → lineup | events | standings (first keeps its top) → seam
  // → <RelatedRow>. Which sections render is data, so one pure helper
  // (`planMatchBody`, tested in `utils.test.ts`) hands the page its body
  // order, its seams and each section's shape; the page carries no class
  // string of its own.
  "app/(main)/wedstrijd/[matchId]/utils.ts": { below: 1, both: 1, above: 1 },
};

/**
 * The loading skeletons that mirror those pages (#2432's mirror rule, #3306
 * rule 5): same container, same seam shapes. Not section sites in their own
 * right, so they stay out of the site totals below. `/sponsors`' loading
 * sits under `(landing)/`, which the glob-free list here names directly.
 */
const SEAM_SPACING_LOADING_SITES: Record<
  string,
  Partial<Record<SeamSpacingShape, number>>
> = {
  "app/(main)/club/(index)/loading.tsx": { below: 1 },
  "app/(main)/club/contact/loading.tsx": { below: 1, both: 1, above: 1 },
  "app/(main)/hulp/loading.tsx": { below: 1 },
  "components/club/BestuurPage/BoardPageLoading.tsx": { below: 1 },
  "app/(landing)/sponsors/loading.tsx": { below: 1 },
  // hero → seam → lineup (top opening) → seam → events → seam → standings →
  // seam → <RelatedRow> (the skeleton draws all three sections).
  "app/(main)/wedstrijd/[matchId]/loading.tsx": { below: 1, both: 2 },
};

const NO_SEAM_SHAPES: Record<SeamSpacingShape, number> = {
  both: 0,
  below: 0,
  above: 0,
  bottom: 0,
};

/** True when `source` carries any seam shape at all. */
const carriesSeamShape = (source: string): boolean =>
  Object.values(seamSpacingShapes(source)).some((n) => n > 0);

describe("a section side that touches a seam gives back one step (#3335, #3336)", () => {
  it.each(Object.entries(SEAM_SPACING_SITES))(
    "%s — carries exactly the pinned seam shapes",
    (relPath, expected) => {
      expect(scannableSources).toContain(relPath);
      expect(seamSpacingShapes(code.get(relPath)!)).toEqual({
        ...NO_SEAM_SHAPES,
        ...expected,
      });
    },
  );

  it.each(Object.entries(SEAM_SPACING_LOADING_SITES))(
    "%s — the loading skeleton carries its page's seam shapes",
    (relPath, expected) => {
      expect(scannableSources).toContain(relPath);
      expect(seamSpacingShapes(code.get(relPath)!)).toEqual({
        ...NO_SEAM_SHAPES,
        ...expected,
      });
    },
  );

  // Tree-wide, like the retired-pair scan below: `py-10 sm:py-14` used to be
  // banned everywhere, so a stray one must not slip in just because it is
  // legitimate somewhere now. A new seam page adds its own entry by hand.
  it.each(
    productionSources.filter(
      (relPath) =>
        !(relPath in SEAM_SPACING_SITES) &&
        !(relPath in SEAM_SPACING_LOADING_SITES),
    ),
  )("%s — carries no seam shape it has not pinned", (relPath) => {
    expect(carriesSeamShape(code.get(relPath)!)).toBe(false);
  });

  it("catches a seam shape in an unlisted file, and only a whole-class one", () => {
    expect(carriesSeamShape('className="py-10 sm:py-14"')).toBe(true);
    expect(carriesSeamShape('className="pt-12 pb-10 sm:pt-16 sm:pb-14"')).toBe(
      true,
    );
    expect(carriesSeamShape('className="pt-10 pb-12 sm:pt-14 sm:pb-16"')).toBe(
      true,
    );
    expect(carriesSeamShape('className="pb-10 sm:pb-14"')).toBe(true);
    // A variant-prefixed token is a different class, not the base one.
    expect(carriesSeamShape('className="md:pb-10 sm:pb-14"')).toBe(false);
    expect(carriesSeamShape('className="lg:py-10 sm:py-14"')).toBe(false);
    expect(carriesSeamShape('className="py-12 sm:py-16"')).toBe(false);
  });

  it("classifies a line by the largest shape it carries in full", () => {
    expect(
      seamSpacingShapes('className="pt-12 pb-10 sm:pt-16 sm:pb-14"'),
    ).toEqual({ both: 0, below: 1, above: 0, bottom: 0 });
    expect(seamSpacingShapes('className="pb-10 sm:pb-14"')).toEqual({
      both: 0,
      below: 0,
      above: 0,
      bottom: 1,
    });
    expect(seamSpacingShapes('className="py-12 sm:py-16"')).toEqual({
      both: 0,
      below: 0,
      above: 0,
      bottom: 0,
    });
  });
});

/**
 * Rule 16's second half (review finding 4): the pinned site lists above
 * prove the named sites carry the value (plain `py-12 sm:py-16` in
 * `SECTION_SPACING_SITES`, the seam shapes in `SEAM_SPACING_SITES`); this
 * proves nothing ELSE in
 * the tree still carries one of the eight pairs it replaced. Tree-wide by
 * design, not a hand-list — unlike the positive check, a retired pair is
 * specific enough (two exact tokens, `sm:`/`md:`/`lg:` included) that a
 * blind scan doesn't return the false positives a bare `py-*` sweep would
 * (measured: zero false positives across `apps/web/src` when this rule was
 * added, loading.tsx included except the one exemption below).
 *
 * Scoped to `productionSources` (drops stories/tests, matching every other
 * rule here) minus the homepage — `app/(landing)/(home)/` and
 * `components/home/` — which #2402 owns and #2479 excluded outright: its
 * `py-12 md:py-16` / `py-16 md:py-20` bands, and `SponsorsBlock`'s homepage
 * caller pinning its own pre-#2571 `py-16 sm:py-16 md:py-20` (review
 * finding 2), are that ticket's values to change, not a violation this one
 * should flag.
 */
const RETIRED_SECTION_PADDING_PAIRS: readonly (readonly [string, string])[] = [
  // `py-10 sm:py-14` left this list in #3335: a section between two seams
  // pads exactly that now (`SEAM_SPACING_SITES` pins where).
  ["py-8", "sm:py-12"],
  ["py-10", "md:py-14"],
  ["py-12", "md:py-16"],
  ["py-12", "lg:py-16"],
  ["py-14", "sm:py-20"],
  ["py-16", "md:py-20"],
  ["py-16", "lg:py-24"],
  ["py-24", "sm:py-32"],
];

/** True when `base` and `variant` land on the same source line — the same
 *  token-boundary, same-line test `sectionSpacingOccurrences` uses for the
 *  target value, applied here to a retired one instead. */
const hasPairOnSameLine = (
  source: string,
  base: string,
  variant: string,
): boolean => {
  const baseToken = classToken(base);
  const variantToken = classToken(variant);
  return source
    .split("\n")
    .some((line) => baseToken.test(line) && variantToken.test(line));
};

/** True when `source` carries any of the eight retired pairs at all. */
const hasAnyRetiredPair = (source: string): boolean => {
  return RETIRED_SECTION_PADDING_PAIRS.some(([base, variant]) =>
    hasPairOnSameLine(source, base, variant),
  );
};

/**
 * Every file that legitimately still carries exactly one retired pair, and
 * which one — rule 8's shape: pinned by declaration, not by file alone, so
 * a *second*, undocumented retired pair landing in the same file later
 * still fails.
 *
 * - `ploegen/[slug]/(detail)/view.tsx` + its `loading.tsx` — `<TeamHero>`'s
 *   own `py-8 sm:py-12` (#2876) and the skeleton that mirrors it exactly.
 * - `PageHero.tsx` + `PageHeroSkeleton.tsx` — the dark-band register's own
 *   `py-14 sm:py-20` (#2426/#2442), the shared opening every route composes
 *   rather than reimplements.
 * - `ErrorState.tsx` — excluded outright by #2433, untouched by #2479.
 */
const RETIRED_PAIR_EXEMPTIONS: Record<string, readonly [string, string]> = {
  "app/(main)/ploegen/[slug]/(detail)/view.tsx": ["py-8", "sm:py-12"],
  "app/(main)/ploegen/[slug]/(detail)/loading.tsx": ["py-8", "sm:py-12"],
  "components/layout/PageHero/PageHero.tsx": ["py-14", "sm:py-20"],
  "components/layout/PageHero/PageHeroSkeleton.tsx": ["py-14", "sm:py-20"],
  "components/design-system/ErrorState/ErrorState.tsx": ["py-16", "md:py-20"],
};

/** The homepage — excluded outright, not matched-and-exempted (#2402/#2479
 *  own it; there is no "one homepage pair" to pin the way the seven table
 *  entries above pin one hero/skeleton pair each). */
const isHomepageSource = (relPath: string): boolean =>
  relPath.startsWith("app/(landing)/(home)/") ||
  relPath.startsWith("components/home/");

const retiredPairScannableSources = productionSources.filter(
  (relPath) =>
    !(relPath in RETIRED_PAIR_EXEMPTIONS) && !isHomepageSource(relPath),
);

describe("no retired section-padding pair remains, outside the homepage (#2571)", () => {
  it.each(retiredPairScannableSources)(
    "%s — carries none of the eight retired py-* pairs",
    (relPath) => {
      expect(hasAnyRetiredPair(code.get(relPath)!)).toBe(false);
    },
  );
});

/**
 * Held to its exact pinned pair, rule 8's/rule 13's shape — a file that has
 * genuinely lost its one retired pair (fixed, or the component it mirrors
 * changed again) must have the entry removed, and this fails loudly the day
 * that happens rather than quietly stop testing a file that no longer needs
 * the carve-out.
 */
describe("rule 16's retired-pair exemptions are pinned to their exact pair (#2571)", () => {
  it.each(Object.entries(RETIRED_PAIR_EXEMPTIONS))(
    "%s — still actually carries %s %s",
    (relPath, [base, variant]) => {
      expect(scannableSources).toContain(relPath);
      expect(hasPairOnSameLine(code.get(relPath)!, base, variant)).toBe(true);
    },
  );
});

/**
 * The map is derived by hand (rule 12's own shape), so an edit that emptied
 * it would read as a pass on every site. Pinned totals, plus the detector's
 * own coverage against the shapes it must tell apart — the same self-test
 * convention every other rule in this file carries.
 */
describe("rule 16 catches what it claims to (#2571)", () => {
  it("covers 28 files and 43 sites in total (plain and seam, one file counted once)", () => {
    // A section site is a plain `py-12 sm:py-16` or a seam shape (#3335); a
    // `bottom` override sits on top of a component's own plain site, so it
    // adds neither a file nor a site.
    const seamSites = Object.entries(SEAM_SPACING_SITES).map(
      ([relPath, { both = 0, below = 0, above = 0 }]) =>
        [relPath, both + below + above] as const,
    );
    const files = new Set([
      ...Object.keys(SECTION_SPACING_SITES),
      ...seamSites.filter(([, n]) => n > 0).map(([relPath]) => relPath),
    ]);
    const sites =
      Object.values(SECTION_SPACING_SITES).reduce((a, b) => a + b, 0) +
      seamSites.reduce((a, [, n]) => a + n, 0);
    expect(files.size).toBe(28);
    expect(sites).toBe(43);
  });

  it("counts a contiguous pair on one line", () => {
    expect(sectionSpacingOccurrences('className="py-12 sm:py-16"')).toBe(1);
  });

  it("counts a pair split by an intervening base utility on the same line", () => {
    expect(
      sectionSpacingOccurrences('className="py-12 text-center sm:py-16"'),
    ).toBe(1);
  });

  it("counts a pair inside a cn() call alongside a forwarded className", () => {
    expect(
      sectionSpacingOccurrences(
        'className={cn("bg-cream py-12 sm:py-16", className)}',
      ),
    ).toBe(1);
  });

  it("counts every site in a file with more than one", () => {
    const source = [
      'className="py-12 sm:py-16"',
      'className="py-12 sm:py-16"',
    ].join("\n");
    expect(sectionSpacingOccurrences(source)).toBe(2);
  });

  it("does not count the base token alone", () => {
    expect(sectionSpacingOccurrences('className="py-12"')).toBe(0);
  });

  it("does not count the variant token alone", () => {
    expect(sectionSpacingOccurrences('className="sm:py-16"')).toBe(0);
  });

  it("does not count a retired pair — the exact family this ticket migrates away from", () => {
    expect(sectionSpacingOccurrences('className="py-10 md:py-14"')).toBe(0);
    expect(sectionSpacingOccurrences('className="py-12 lg:py-16"')).toBe(0);
  });

  it("does not match py-12 as a substring of a longer utility", () => {
    expect(sectionSpacingOccurrences('className="py-120 sm:py-16"')).toBe(0);
  });

  it("does not match sm:py-16 inside a different variant", () => {
    // "md:sm:py-16" is a different class; the whole-class match (#3335) no
    // longer finds the literal "sm:py-16" substring inside it.
    expect(sectionSpacingOccurrences('className="py-12 md:sm:py-16"')).toBe(0);
  });

  it("does not count the two tokens when they land on different lines", () => {
    const source = ['className="py-12"', 'className="sm:py-16"'].join("\n");
    expect(sectionSpacingOccurrences(source)).toBe(0);
  });

  it("covers all eight retired pairs, and none of them is the target value", () => {
    expect(RETIRED_SECTION_PADDING_PAIRS).toHaveLength(8);
    expect(RETIRED_SECTION_PADDING_PAIRS).not.toContainEqual([
      SECTION_SPACING_BASE,
      SECTION_SPACING_VARIANT,
    ]);
  });

  it("flags each retired pair on its own line", () => {
    for (const [base, variant] of RETIRED_SECTION_PADDING_PAIRS) {
      expect(
        hasPairOnSameLine(`className="${base} ${variant}"`, base, variant),
      ).toBe(true);
    }
  });

  it("does not flag a retired pair's tokens split across two lines", () => {
    const source = ['className="py-10"', 'className="md:py-14"'].join("\n");
    expect(hasPairOnSameLine(source, "py-10", "md:py-14")).toBe(false);
  });

  it("hasAnyRetiredPair matches any one of the eight, not only the first", () => {
    expect(hasAnyRetiredPair('className="py-16 lg:py-24"')).toBe(true);
    expect(hasAnyRetiredPair('className="py-24 sm:py-32"')).toBe(true);
  });

  it("hasAnyRetiredPair leaves the target value and unrelated padding alone", () => {
    expect(hasAnyRetiredPair('className="py-12 sm:py-16"')).toBe(false);
    expect(hasAnyRetiredPair('className="px-4 py-2"')).toBe(false);
  });

  it("isHomepageSource matches both homepage roots and nothing else", () => {
    expect(isHomepageSource("app/(landing)/(home)/page.tsx")).toBe(true);
    expect(isHomepageSource("components/home/BannerSlot/BannerSlot.tsx")).toBe(
      true,
    );
    expect(isHomepageSource("app/(landing)/jeugd/(index)/page.tsx")).toBe(
      false,
    );
    expect(isHomepageSource("components/homepage/Foo.tsx")).toBe(false);
  });

  it("every exemption is a real, scannable file", () => {
    for (const relPath of Object.keys(RETIRED_PAIR_EXEMPTIONS)) {
      expect(scannableSources).toContain(relPath);
    }
  });

  it("reproduces the bisect: a throwaway retired pair in an unlisted file is caught", () => {
    // The exact check this ticket's review asked to see fail before it
    // passes — a #2571 review round 1 regression reproduction, not a
    // synthetic snippet: a retired pair landing on a file this rule does
    // scan (not a story, not a test, not the homepage, not a pinned
    // exemption) must be visible to `hasAnyRetiredPair`.
    const relPath = "components/staff/StaffRoles/StaffRoles.tsx";
    expect(retiredPairScannableSources).toContain(relPath);
    expect(hasAnyRetiredPair('className="py-10 md:py-14"')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rule 17 (#2568) — the soft ink token is never a text colour
// ---------------------------------------------------------------------------

/**
 * Two tiers of text colour, not three (#2551, DESIGN.md → The Two-Tier Text
 * Rule). `ink-soft` sits 1.20:1 from `ink`, so as a text colour it is not a
 * tier at all. The token itself stays — it is a dark surface layered on a dark
 * surface (`globals.css`'s `.kcvv-spinner-scarf--white`) — so only the `text-`
 * utility is banned, with any variant prefix (`hover:`, `file:`). The eslint
 * rule in `apps/web/eslint.config.mjs` catches it at the keyboard; this holds
 * it in the tree, tests and stories included.
 */
const TEXT_INK_SOFT = /(?<![\w-])text-ink-soft(?![\w-])/;

describe("the soft ink token is never a text colour (#2568)", () => {
  it.each(scannableSources)("%s — no text-ink-soft", (relPath) => {
    expect(TEXT_INK_SOFT.test(code.get(relPath)!)).toBe(false);
  });
});

describe("rule 17 catches what it claims to (#2568)", () => {
  it.each([
    ['<p className="text-ink-soft text-sm">'],
    ['className={cn("mt-1", isDark ? "text-cream" : "text-ink-soft")}'],
    ['"hover:text-ink-soft file:text-ink-soft"'],
  ])("flags %s", (snippet) => {
    expect(TEXT_INK_SOFT.test(snippet)).toBe(true);
  });

  it.each([
    ['<div className="bg-ink-soft">'],
    ['"text-ink text-ink-muted"'],
    ['"text-ink-softer"'],
  ])("leaves %s alone", (snippet) => {
    expect(TEXT_INK_SOFT.test(snippet)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rule 18 (#3332) — a round person avatar renders through <RoundAvatar>
// ---------------------------------------------------------------------------

/**
 * The people on the site are one family of circles: one size ramp (24 / 40 /
 * 64), one ring, one monogram look, one initials helper (#3304, built in #3331).
 * The family only holds if nobody draws a person's circle by hand — the article
 * avatars were exactly that until #3332, and the same person looked different on
 * `/hulp` and in an article.
 *
 * What the rule can see is the class list that makes a disc: `rounded-full`
 * **and** a disc's content shape — `overflow-hidden` or `object-cover` (a
 * clipped photo), or `items-center` with `justify-center` (a centred monogram).
 * A dot, a skeleton and a pill carry `rounded-full` without either, so they
 * pass. The class list is one unit: every string literal inside one `className`
 * attribute or `cn(...)` call is joined before it is tested, so a disc cannot
 * dodge the rule by splitting its classes across arguments or hiding one behind
 * `cond && "overflow-hidden"`. A literal outside any such expression (a class
 * constant) is a unit on its own. The primitive's own file is the one place that
 * may draw the disc. A disc that is **not a person** — a club crest, a team's
 * fallback shield, a stamp — is exempt by name and pinned to its exact count,
 * rule 8's shape: a file dropped from the scan by name alone could grow a
 * second, undocumented hand-rolled avatar and no test would see it.
 *
 * Sizing is out of reach on purpose: a hand-rolled avatar sizes its box from a
 * variable (`tokens.box`), so only the content shape is a stable signature.
 */
const STRING_LITERAL_G = new RegExp(STRING_LITERAL.source, "g");
const CLASS_EXPRESSION_START = /\bclassName=|\bcn\(/g;

/** The `{...}` / `(...)` / `"..."` expression opening at `open`, string-aware. */
const expressionAt = (source: string, open: number): string => {
  if (!/[{(]/.test(source[open] ?? "")) {
    STRING_LITERAL_G.lastIndex = open;
    const literal = STRING_LITERAL_G.exec(source);
    return literal?.index === open ? literal[0] : "";
  }
  const scan = { depth: 0, i: open };
  while (scan.i < source.length) {
    STRING_LITERAL_G.lastIndex = scan.i;
    const literal = STRING_LITERAL_G.exec(source);
    const next = literal?.index ?? source.length;
    for (; scan.i < next; scan.i++) {
      if (/[{(]/.test(source[scan.i]!)) scan.depth++;
      else if (/[})]/.test(source[scan.i]!) && --scan.depth === 0) {
        return source.slice(open, scan.i + 1);
      }
    }
    scan.i = next + (literal?.[0].length ?? 0);
  }
  return source.slice(open);
};

/** The class lists in `source`: one joined unit per outermost className / cn(). */
const classUnits = (source: string): string[][] => {
  const units: string[][] = [];
  const spans: [number, number][] = [];
  for (const m of source.matchAll(CLASS_EXPRESSION_START)) {
    if (spans.some(([from, to]) => m.index >= from && m.index < to)) continue;
    const open = m.index + m[0].length - (m[0].endsWith("(") ? 1 : 0);
    const expression = expressionAt(source, open);
    spans.push([m.index, open + expression.length]);
    units.push(expression.match(STRING_LITERAL_G) ?? []);
  }
  for (const m of source.matchAll(STRING_LITERAL_G)) {
    if (!spans.some(([from, to]) => m.index >= from && m.index < to)) {
      units.push([m[0]]);
    }
  }
  return units;
};

/** Every class list in `source` that is a round disc. */
const roundDiscs = (source: string): string[][] => {
  return classUnits(source).filter((literals) => {
    const tokens = new Set(
      literals.flatMap((literal) => literal.slice(1, -1).split(/\s+/)),
    );
    return (
      tokens.has("rounded-full") &&
      (tokens.has("overflow-hidden") ||
        tokens.has("object-cover") ||
        (tokens.has("items-center") && tokens.has("justify-center")))
    );
  });
};

/** The one file that draws the family's disc. */
const ROUND_AVATAR_HOME =
  "components/design-system/RoundAvatar/RoundAvatar.tsx";

/** Round discs that are not a person. The count is how many the file holds today. */
const ROUND_DISC_EXEMPT_DECLARATIONS: Record<string, number> = {
  // A club crest's placeholder disc.
  "components/design-system/Crest/Crest.tsx": 1,
  // A team's initial shield when it has no logo — a team, not a person.
  "components/match/MatchHero/MatchHero.tsx": 1,
  "components/match/MatchEvents/MatchEvents.tsx": 1,
  // The rotated "no results" stamp — round, not a person (#3304).
  "components/search/SearchAnswerCard.tsx": 1,
  // The transfer hero's club badge — a club (the interview credit chip is a
  // person and renders through the primitive).
  "components/article/EditorialHero/_variant-parts.tsx": 1,
};

const roundDiscSources = productionSources.filter(
  (relPath) =>
    relPath !== ROUND_AVATAR_HOME &&
    !(relPath in ROUND_DISC_EXEMPT_DECLARATIONS),
);

describe("a round person avatar renders through <RoundAvatar> (#3332)", () => {
  it.each(roundDiscSources)("%s — no hand-rolled round disc", (relPath) => {
    expect(roundDiscs(code.get(relPath)!)).toEqual([]);
  });
});

describe("rule 18's exemptions are pinned to their exact disc count (#3332)", () => {
  it.each(Object.entries(ROUND_DISC_EXEMPT_DECLARATIONS))(
    "%s — holds exactly %i disc(s)",
    (relPath, count) => {
      expect(roundDiscs(code.get(relPath)!)).toHaveLength(count);
    },
  );
});

describe("rule 18 catches what it claims to (#3332)", () => {
  it("scans the article avatars and the hero credit chip, the primitive's own file excepted", () => {
    for (const file of [
      "components/design-system/SubjectAvatar/SubjectAvatar.tsx",
      "components/design-system/SubjectAvatar/SubjectAvatarCluster.tsx",
    ]) {
      expect(roundDiscSources).toContain(file);
    }
    expect(roundDiscSources).not.toContain(ROUND_AVATAR_HOME);
    expect(scannableSources).toContain(ROUND_AVATAR_HOME);
  });

  it("sees the primitive's own disc, so the rule is not blind to its home", () => {
    expect(roundDiscs(code.get(ROUND_AVATAR_HOME)!)).toHaveLength(1);
  });

  it.each([
    // The pre-#3332 `<SubjectAvatar>` monogram disc — the bisect.
    [
      '<div className={cn("bg-jersey-deep inline-flex shrink-0 items-center justify-center rounded-full", tokens.box, className)} />',
    ],
    // ...its photo disc.
    [
      '<div className={cn("border-ink relative shrink-0 overflow-hidden rounded-full border", tokens.box)} />',
    ],
    // ...and the cluster's "+N" counter.
    [
      '<span className={cn("bg-jersey-deep text-cream ring-cream inline-flex shrink-0 items-center justify-center rounded-full font-mono ring-2", COUNTER[scale])}>+1</span>',
    ],
    ['<Image className="h-10 w-10 rounded-full object-cover" />'],
    ["const DISC = `flex items-center justify-center rounded-full ${tone}`;"],
    // Classes split across cn() arguments.
    [
      '<span className={cn("inline-flex rounded-full", "items-center", "justify-center", box)} />',
    ],
    // A content-shape class behind a condition.
    [
      '<span className={cn("relative rounded-full", hasPhoto && "overflow-hidden", box)} />',
    ],
    // A cn() call outside a className attribute.
    ['const disc = cn("rounded-full", "overflow-hidden", box);'],
    // A class constant between two JSX-text apostrophes ("foto's" ... "zo'n"):
    // an apostrophe after a letter is not a quote, so it swallows nothing.
    [
      `<p>Een foto's lang</p>
       const DISC = "inline-flex items-center justify-center rounded-full";
       <p>Dat is zo'n goede foto</p>`,
    ],
  ])("flags %s", (snippet) => {
    expect(roundDiscs(snippet)).toHaveLength(1);
  });

  it.each([
    // A dot, a skeleton, a pill: round, but not a disc with content.
    ['"h-2 w-2 rounded-full bg-current"'],
    ['<Skeleton className="h-16 w-16 shrink-0 rounded-full" />'],
    ['"inline-flex items-center rounded-full px-3"'],
    // A disc's content shape without the roundness is a square avatar.
    ['"inline-flex items-center justify-center overflow-hidden"'],
    // A class that merely contains the token's letters.
    ['"rounded-full-ish overflow-hidden"'],
    // Two unrelated class lists in one file are two units, not one.
    ['<><i className="rounded-full" /><b className="overflow-hidden" /></>'],
  ])("leaves %s alone", (snippet) => {
    expect(roundDiscs(snippet)).toEqual([]);
  });

  it("counts a className holding a cn() call once, not twice", () => {
    expect(
      roundDiscs('<i className={cn("rounded-full", "overflow-hidden")} />'),
    ).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Rule 19 (#3330) — the tilt scale has one home: `globals.css`
// ---------------------------------------------------------------------------

/**
 * A card leans and a tape strip tilts from one site scale (#3302, built in
 * #3329, DESIGN.md → The Tilt Scale Rule): the slight tier `--rotate-lean-a..d`
 * for a card, the bigger tier `--rotate-tape-a..f` for a tape strip. Three
 * components kept a pool of their own anyway — `[-1.1, 0.7, -0.5]` in the youth
 * directory, a cycle in the related row, a pair of polaroid tokens — and each
 * one looked local and harmless. The rule keeps a fourth out.
 *
 * What it reads is the declaration of a pool, in code: an identifier naming a
 * rotation, tilt, lean, angle or skew, declared `const`/`let`/`var` and assigned
 * a list (or a record) whose first entry is a degree, bare (`-1.1`, `+1`) or
 * quoted (`"-6deg"`), or a Tailwind rotate class (`"-rotate-1"`); and a tilt
 * custom property
 * (`--rotate-lean-*`, `--rotate-tape-*`, `--tape-rotation`,
 * `--taped-card-rotation`) given a literal degree. A list of token *names*
 * (`["a", "b"]`) or of token *reads* (`"var(--rotate-lean-a)"`) is the scale
 * being used, not redeclared, so it passes — that is `<TapedCardGrid>`'s slot
 * pool and `<NewsGrid>`'s. The token file is a stylesheet, so a scan of `.ts` /
 * `.tsx` source never sees it; a second test pins what it declares instead.
 *
 * Not in reach on purpose: a one-off `rotation={2}` or `rotate-[4deg]` at a call
 * site is not a pool, and a stamp's or a jersey's own angle is not a tape or a
 * lean. They are the next drift to look at, not this rule's.
 */
// An identifier that names a tilt. `lean` needs care — "clean" holds it — so a
// lowercase `lean` only counts at the start of a word (`leanPool`), `Lean` / `LEAN`
// anywhere (`cardLean`, `LEAN_POOL`).
const TILT_NAME =
  "\\w*(?:[Rr]otat|ROTAT|[Tt]ilt|TILT|[Aa]ngle|ANGLE|[Ss]kew|SKEW|(?<![a-z])lean|Lean|LEAN)\\w*";
// A degree, bare (`-1.1`, `+1`, `.5`) or quoted with a unit (`"-6deg"`).
const BARE_DEGREE = "[+-]?\\.?\\d";
const QUOTED_DEGREE = "[\"'`][+-]?\\.?\\d[\\d.]*(?:deg|turn)";
// A Tailwind rotate class (`-rotate-1`, `md:rotate-[0.7deg]`) as a list entry.
const ROTATE_CLASS = "[\"'`](?:[\\w-]+:)*-?rotate-";
const TILT_POOL = new RegExp(
  `\\b(?:const|let|var)\\s+${TILT_NAME}\\s*(?::[^=;]+)?=\\s*(?:` +
    // A list: its first entry is a degree or a rotate class.
    `\\[\\s*(?:${BARE_DEGREE}|${QUOTED_DEGREE}|${ROTATE_CLASS})` +
    // A record: a quoted degree or rotate class under any key, or a bare
    // number under a token-name key (`a`, `md`) — `{ zIndex: 2 }` is no pool.
    `|\\{\\s*(?:["']?\\w+["']?\\s*:\\s*)?(?:${QUOTED_DEGREE}|${ROTATE_CLASS})` +
    `|\\{\\s*["']?\\w{1,2}["']?\\s*:\\s*${BARE_DEGREE}` +
    `)`,
);
const TILT_TOKEN_LITERAL =
  /(?<![\w-])--(?:rotate-(?:lean|tape)-[\w-]+|tape-rotation|taped-card-rotation)["'`]?\s*:\s*["'`]?-?\d/;

/**
 * Every `--rotate-<tier>-*` declaration in a stylesheet, with its value. The name
 * pattern takes hyphens (`--rotate-tape-polaroid-a`), so a token the scale does
 * not name cannot hide from the pin below.
 */
const tiltTokens = (css: string, tier: "lean" | "tape") =>
  [
    ...css.matchAll(
      new RegExp(`^\\s*(--rotate-${tier}-[\\w-]+):\\s*(\\S+?);`, "gm"),
    ),
  ].map((m) => [m[1], m[2]]);

/** True when `source` declares a tilt pool or a tilt token of its own. */
const declaresTilt = (source: string): boolean =>
  TILT_POOL.test(source) || TILT_TOKEN_LITERAL.test(source);

describe("no component declares its own tilt pool (#3330)", () => {
  it.each(productionSources)(
    "%s — reads the scale, declares none",
    (relPath) => {
      expect(declaresTilt(code.get(relPath)!)).toBe(false);
    },
  );
});

describe("the tilt scale lives in globals.css, and only there (#3330)", () => {
  const globals = readFileSync(resolve(srcDir, "app/globals.css"), "utf8");
  it("holds the slight tier, for a card's lean", () => {
    expect(tiltTokens(globals, "lean")).toEqual([
      ["--rotate-lean-a", "-1deg"],
      ["--rotate-lean-b", "-0.5deg"],
      ["--rotate-lean-c", "0.5deg"],
      ["--rotate-lean-d", "1deg"],
    ]);
  });

  it("holds the bigger tier, for a tape strip", () => {
    expect(tiltTokens(globals, "tape")).toEqual([
      ["--rotate-tape-a", "-6deg"],
      ["--rotate-tape-b", "-4deg"],
      ["--rotate-tape-c", "-2deg"],
      ["--rotate-tape-d", "2deg"],
      ["--rotate-tape-e", "4deg"],
      ["--rotate-tape-f", "6deg"],
    ]);
  });
});

describe("rule 19 catches what it claims to (#3330)", () => {
  it("scans the three components this ticket moved, and the primitives that read the scale", () => {
    for (const file of [
      "components/team/YouthDirectory/YouthDirectory.tsx",
      "components/related/RelatedRow/RelatedRow.tsx",
      "components/article/blocks/EventFactInline/EventFactInline.tsx",
      "components/design-system/TapeStrip/TapeStrip.tsx",
      "components/design-system/TapedCard/TapedCard.tsx",
      "components/design-system/TapedCardGrid/TapedCardGrid.tsx",
    ]) {
      expect(productionSources).toContain(file);
    }
  });

  it("sees a hyphenated token the scale does not name", () => {
    expect(
      tiltTokens(
        "  --rotate-tape-polaroid-a: -5deg;\n  --rotate-tape-a: -6deg;",
        "tape",
      ),
    ).toEqual([
      ["--rotate-tape-polaroid-a", "-5deg"],
      ["--rotate-tape-a", "-6deg"],
    ]);
  });

  it.each([
    // The youth directory's pool, before #3330 — the bisect.
    ["const CARD_ROTATIONS = [-1.1, 0.7, -0.5];"],
    // The grid's tape pool, before #3329: degrees as quoted strings, over lines.
    ['const TAPE_ROTATION_POOL = [\n  "-1deg",\n  "-2deg",\n];'],
    // A pool named for the lean, the angle or the skew, not only rotation or tilt.
    ["const LEAN_POOL = [-1, 1];"],
    ["const cardLean = [0.5, -0.5];"],
    ["const cardAngles = [.5, -.5];"],
    ["const skews = [+1, 2];"],
    // A pool of Tailwind rotate classes.
    ['const ROTATION_CLASSES = ["-rotate-1", "rotate-[0.7deg]"];'],
    ['const tilts = ["md:rotate-2", "-rotate-1"];'],
    // A typed declaration, and a positive first entry.
    ["const TILTS: number[] = [0.5, 1];"],
    ["export const rotationPool: readonly number[] = [2, -2] as const;"],
    // A record keyed by token name, valued in degrees.
    ["const ROTATION_DEG = { a: -1, b: 1 };"],
    ['const ROTATION_DEG: Record<Pick, string> = { "a": "-1deg" };'],
    // A tilt token redeclared in a style object, or a template.
    ['style={{ "--rotate-tape-a": "-3deg" }}'],
    ["const css = `--rotate-lean-b: -0.5deg;`;"],
    // The polaroid tokens, before #3329.
    ["const css = `--rotate-tape-polaroid-a: -5deg;`;"],
    // The grid's retired tape variable, given a degree.
    ['const slot = { "--tape-rotation": "-4deg" };'],
    ['const slot = { "--taped-card-rotation": 1 };'],
  ])("flags %s", (snippet) => {
    expect(declaresTilt(snippet)).toBe(true);
  });

  it.each([
    // A pool of token names is the scale being used.
    ['const ROTATION_CYCLE = ["a", "b", "c", "d", "none"] as const;'],
    ['const SLOT_ROTATIONS: NewsCardRotation[] = ["a", "b", "a"];'],
    // A pool of token reads is the scale being read.
    [
      'const ROTATION_POOL = [\n  "var(--rotate-lean-a)",\n  "var(--rotate-lean-b)",\n] as const;',
    ],
    // A record that is not a pool of degrees.
    ["const tiltStyle = { zIndex: 2 };"],
    ['const angleLabel = { label: "Hoek", count: 3 };'],
    // "clean" holds "lean", and is not a tilt.
    ["const cleanItems = [1, 2, 3];"],
    // A custom property given a read, not a literal.
    ['{ "--taped-card-rotation": ROTATION_POOL[index] }'],
    ['style={{ transform: "rotate(var(--taped-card-rotation, 0deg))" }}'],
    // A list that is not about a tilt, even when it starts with a number.
    ["const TAPE_LEFT_POOL = [4, 7, 10, 12];"],
    ["const widths = [1, 2, 3];"],
    // A default parameter and a plain field are not pools.
    ["function f({ rotation = 2 }) {}"],
    ["const rotation = span(random, -0.9, 0.9);"],
  ])("leaves %s alone", (snippet) => {
    expect(declaresTilt(snippet)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rule 20 (R208, #4006) — a product file that imports `next/link` names `<LinkPendingDots />`
// ---------------------------------------------------------------------------

/**
 * A tap on an internal link waits as the compact dots on the tapped link
 * (`apps/web/DESIGN.md` → Motion, the fourth waiting job): `<LinkPendingDots />`
 * is a child of every internal `<Link>`, because `useLinkStatus` reads the
 * nearest ancestor `<Link>`. The placement was a convention until 9 files had
 * dropped it (#3959 ruled it a check). This reads the file, not the element: a
 * product file that imports `next/link` (a value import: `import type` and an
 * import whose specifiers are all `type` are not one) must name `LinkPendingDots`
 * in its code, a comment or a string does not count, or be on the allow list
 * below with its reason. It cannot see which `<Link>` of a
 * file with two is missing the dots; the file is the unit, as in R13's list.
 * A test and a story are not product files (`productionSources`).
 */
const LINK_IMPORT = /^\s*import\s+([^;]*?)\s+from\s*["']next\/link["']/gm;
/** An import clause that brings a value: a default, a namespace, or a named specifier with no `type`. */
const bringsValue = (clause: string): boolean => {
  if (/^type\s/.test(clause)) return false;
  const named = /\{([^}]*)\}/.exec(clause);
  if (
    clause
      .replace(/\{[^}]*\}/, "")
      .replace(/,/g, "")
      .trim() !== ""
  )
    return true;
  return (named?.[1] ?? "")
    .split(",")
    .map((specifier) => specifier.trim())
    .some((specifier) => specifier !== "" && !/^type\s/.test(specifier));
};
const importsNextLink = (source: string): boolean =>
  [...source.matchAll(LINK_IMPORT)].some(([, clause]) =>
    bringsValue(clause!.trim()),
  );
/** The name in code: a string or a template that holds it does not count. */
const namesLinkPendingDots = (source: string): boolean =>
  /\bLinkPendingDots\b/.test(
    source.replace(new RegExp(STRING_LITERAL.source, "g"), '""'),
  );

/**
 * Files that import `next/link` and name no dots, each with its reason. Only a
 * file whose `<Link>`s are all external or `#hash`, or a wrapper that hands the
 * link its children, belongs here; an internal `<Link>` gets the dots instead.
 * A new entry is a deliberate edit in review.
 */
const LINK_PENDING_DOTS_EXEMPT: Readonly<Record<string, string>> = {
  "components/travel/Travel.tsx":
    "`TravelLink` is a wrapper that forwards its children: every `MatchTravelLink` caller puts the dots in them",
  "components/sponsors/SponsorTile/SponsorTile.tsx":
    "the only link is the sponsor's own website, an external https URL",
  "components/sponsors/HoofdSponsorTile/HoofdSponsorTile.tsx":
    "the only link is the sponsor's own website, an external https URL",
  "components/sponsors/FeaturedSponsorCard/FeaturedSponsorCard.tsx":
    "the only link is the sponsor's own website, an external https URL",
};

const linkFiles = productionSources.filter((relPath) =>
  importsNextLink(code.get(relPath)!),
);

describe("an internal link shows its pending dots (R208, #4006)", () => {
  it("reads the files that import `next/link`", () => {
    expect(linkFiles.length).toBeGreaterThan(30);
  });

  it.each(linkFiles.filter((f) => !(f in LINK_PENDING_DOTS_EXEMPT)))(
    "%s names <LinkPendingDots />",
    (relPath) => {
      expect(namesLinkPendingDots(code.get(relPath)!)).toBe(true);
    },
  );

  it.each(Object.keys(LINK_PENDING_DOTS_EXEMPT))(
    "%s is on the allow list and still needs to be",
    (relPath) => {
      const source = code.get(relPath);
      expect(source, "the allow list names a file that is gone").toBeDefined();
      expect(importsNextLink(source!)).toBe(true);
      expect(namesLinkPendingDots(source!)).toBe(false);
    },
  );
});

describe("rule 20 catches what it claims to (R208, #4006)", () => {
  it.each([
    ['import Link from "next/link";'],
    ['import Link, { type LinkProps } from "next/link";'],
    ['import {\n  useLinkStatus,\n} from "next/link";'],
    ["const a = 1;\nimport Link from 'next/link';"],
    ['import Link, { type LinkProps } from "next/link";'],
    ['import { type LinkProps, useLinkStatus } from "next/link";'],
    ['import * as nextLink from "next/link";'],
  ])("reads the import in %s", (snippet) => {
    expect(importsNextLink(snippet)).toBe(true);
  });

  it.each([
    ['import type Link from "next/link";'],
    ['import type { LinkProps } from "next/link";'],
    ['import { type LinkProps } from "next/link";'],
    ['import { type LinkProps, type LinkRestProps } from "next/link";'],
    ['import {\n  type LinkProps,\n} from "next/link";'],
    ['import { Spinner } from "@/components/design-system/Spinner";'],
    ['const a = "import Link from next/link";'],
  ])("does not read an import in %s", (snippet) => {
    expect(importsNextLink(snippet)).toBe(false);
  });

  it("counts the name in code, not in a comment or a string", () => {
    const strip = (source: string) =>
      source.replace(COMMENT_OR_STRING, (token) =>
        token.startsWith("/") ? "" : token,
      );
    expect(
      namesLinkPendingDots(strip("<Link href={h}><LinkPendingDots /></Link>")),
    ).toBe(true);
    expect(
      namesLinkPendingDots(strip("// put <LinkPendingDots /> here\n<Link />")),
    ).toBe(false);
    expect(
      namesLinkPendingDots(strip('const note = "no LinkPendingDots here";')),
    ).toBe(false);
    expect(namesLinkPendingDots(strip("const note = `LinkPendingDots`;"))).toBe(
      false,
    );
    expect(
      namesLinkPendingDots(
        strip('import { LinkPendingDots } from "@/components/design-system";'),
      ),
    ).toBe(true);
  });
});
