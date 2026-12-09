/**
 * Prose rules of `DESIGN.md` and the locked mock-ups that a script can hold
 * (#3972: R143, R144, R145, R146, R147, R224; #4003: R41). Each rule is a pure check over
 * source text, tested twice: on an inline bad and good sample (the bad one is
 * reported), and on the real tree (zero breaks, and the scan read at least one
 * file). Source is read as text; the JSX tags by `jsx-tags.ts`.
 *
 * Gaps, one line each: R143 and R145 do not see a class or tag built from a
 * variable; R146 does not read a font family set in a style prop, nor a `require()` or `import()` of `next/font`; R147 reads
 * only the printed forms named at `foundationClaims`; R144 reads a `className` by its
 * literal parts, so a class a template hole or a conditional adds or drops is not seen;
 * R224 checks the torso fill's binding, not the outline or the collar.
 */
import { describe, expect, it } from "vitest";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripComments } from "../vr/story-source";
import { jsxOpeningTags } from "./jsx-tags";

const webDir = resolve(__dirname, "../..");
const srcDir = resolve(webDir, "src");

// ---------------------------------------------------------------------------
// R143: `bg-manila` appears once per page, on an index page only.
// ---------------------------------------------------------------------------

/**
 * Every source file that may carry the manila tint, with how many times. Each
 * entry is on purpose: the tint chapters one long index page (DESIGN.md, The
 * Manila Rule, #2614), so an entry is one index page's one band, and a second
 * entry is a decision, not a drift.
 */
const MANILA_SITES: Record<string, number> = {
  // `/inhoud`, the site contents: one band, on the one group that takes it.
  "components/club/SiteContents/SiteContents.tsx": 1,
};

const MANILA_USE = /(?<![\w-])[a-z]+-manila(?![\w-])|--color-manila\b/gu;

const manilaBreaks = (files: { path: string; code: string }[]): string[] => {
  const counts = files
    .map(({ path, code }) => ({
      path,
      count: stripComments(code).match(MANILA_USE)?.length ?? 0,
    }))
    .filter((f) => f.count > 0);
  return [
    ...counts
      .filter(({ path }) => !(path in MANILA_SITES))
      .map(({ path }) => `${path}: manila outside the allow list`),
    ...Object.entries(MANILA_SITES)
      .filter(
        ([path, want]) =>
          (counts.find((c) => c.path === path)?.count ?? 0) !== want,
      )
      .map(
        ([path, want]) => `${path}: manila is not used exactly ${want} time`,
      ),
  ];
};

// ---------------------------------------------------------------------------
// R144: `<html>` and `<body>` both carry `overflow-x-clip`, never `overflow-x-hidden`.
// ---------------------------------------------------------------------------

/** The utility a class token names, variant prefixes (`md:`, `hover:`) dropped. */
const utilityOf = (token: string): string => token.split(":").at(-1)!;

const rootOverflowBreaks = (code: string): string[] => {
  const tags = jsxOpeningTags(code, ["html", "body"]);
  return ["html", "body"].flatMap((name) => {
    // Every branch of the document: a second `return` with its own <body> is read too.
    const own = tags.filter((t) => t.name === name);
    if (own.length === 0) return [`<${name}> not found`];
    return own.flatMap((tag) => [
      // The clip has to hold at every width, so only the bare utility counts.
      ...(tag.classNames.includes("overflow-x-clip")
        ? []
        : [`<${name}> has no overflow-x-clip`]),
      ...(tag.classNames.some((t) => utilityOf(t) === "overflow-x-hidden")
        ? [`<${name}> has overflow-x-hidden`]
        : []),
    ]);
  });
};

// ---------------------------------------------------------------------------
// R145: an artefact never takes an accessible name.
// ---------------------------------------------------------------------------

const ARTEFACTS = ["JerseyShirt", "SubjectAvatar", "SubjectAvatarCluster"];
/** The props that give an element an accessible name; both halves of R145 read the same list. */
const NAME_WORDS = "aria-label|aria-labelledby|ariaLabel|alt|title";
const NAME_PROP = new RegExp(`^(?:${NAME_WORDS})$`, "u");
const NAME_PROP_DECLARATION = new RegExp(
  `["']?\\b(?:${NAME_WORDS})\\b["']?\\??\\s*:`,
  "u",
);

const artefactNameBreaks = (path: string, code: string): string[] => {
  return jsxOpeningTags(code, ARTEFACTS).flatMap((tag) =>
    tag.attributes
      .filter((a) => NAME_PROP.test(a))
      .map((a) => `${path}: <${tag.name}> takes ${a}`),
  );
};

/** A component file that declares a name prop (`aria-label`, `alt`...) in its props. */
const artefactPropBreaks = (path: string, code: string): string[] => {
  const clean = stripComments(code);
  return NAME_PROP_DECLARATION.test(clean)
    ? [`${path}: declares a name prop`]
    : [];
};

// ---------------------------------------------------------------------------
// R146: no new typeface.
// ---------------------------------------------------------------------------

const FREIGHT_AND_PLEX = [
  "freight-sans-pro",
  "freight-display-pro",
  "freight-big-pro",
  "freight sans fallback", // metric-matched local() face behind Freight Sans
  "freight display fallback", // metric-matched local() face behind Freight Display/Big
  "ibm plex mono",
];

/**
 * The system faces a stack falls back to. They are the visitor's own fonts, not
 * a typeface the site picks, so the list is on purpose and every name is a
 * stack tail, never first.
 */
const SYSTEM_FALLBACKS = [
  "-apple-system",
  "system-ui",
  "segoe ui",
  "roboto",
  "helvetica neue",
  "arial",
  "georgia",
  "times new roman",
  "consolas",
  "liberation mono",
  "courier",
  "ui-monospace",
  "sfmono-regular",
  "menlo",
  "sans-serif",
  "serif",
  "monospace",
];

const GENERIC_FAMILIES = ["sans-serif", "serif", "monospace"];

/** The faces of a `font-family` value; `var(--x, fallback)` reads as its fallback. */
const familiesOf = (value: string): string[] => {
  // The face `next/font` puts on <html> is IBM Plex Mono, with or without a fallback.
  const flat = value
    .replace(/var\(\s*--font-ibm-plex-mono\s*(?:,[^)]*)?\)/gu, "IBM Plex Mono")
    .replace(/var\(\s*--[\w-]+\s*(?:,\s*([^)]*))?\)/gu, (_, fb) => fb ?? "");
  return flat
    .split(",")
    .map((f) =>
      f
        .trim()
        .replace(/^["']|["']$/gu, "")
        .toLowerCase(),
    )
    .filter(Boolean);
};

/** Faces that are not Freight or IBM Plex Mono, or a system face picked as the first one. */
const unknownFamilies = (value: string): string[] => {
  const families = familiesOf(value);
  if (
    families.length === 1 &&
    ["initial", "inherit", "unset"].includes(families[0]!)
  ) {
    return [];
  }
  return [
    ...families.filter(
      (f) => !FREIGHT_AND_PLEX.includes(f) && !SYSTEM_FALLBACKS.includes(f),
    ),
    // A named system face is a fallback, never the face a stack selects (a generic keyword is no face).
    ...families
      .slice(0, 1)
      .filter(
        (f) => SYSTEM_FALLBACKS.includes(f) && !GENERIC_FAMILIES.includes(f),
      )
      .map((f) => `${f} (first)`),
  ];
};

/** The family list of a `font:` shorthand (`font: 1rem/1.5 "Face", serif`): what follows the size. */
const shorthandFamilies = (value: string): string =>
  /^(?:.*?\s)?(?:-?[\d.]+(?:px|r?em|pt|%|vw|vh)|(?:xx?-)?(?:small|large)|medium|smaller|larger)(?:\/\S+)?\s+(.+)$/u.exec(
    value,
  )?.[1] ?? value;

/** Every `font-family`, `font:` and `--font-*` declaration of a stylesheet, as its family list. */
const fontDeclarations = (css: string): string[] => {
  const clean = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  return Array.from(
    clean.matchAll(
      /(?<![\w-])(font-family|font|--font-(?!weight|size|feature|variation)[\w*-]*|--[\w-]+-font-family)\s*:\s*([^;{}]+?)\s*(?:;|(?=\}))/gu,
    ),
    (m) => (m[1] === "font" ? shorthandFamilies(m[2]!) : m[2]!),
  ).filter((v) => !/^var\(--[\w-]+\)$/u.test(v));
};

const fontLoaderBreaks = (code: string): string[] => {
  const imports = Array.from(
    stripComments(code).matchAll(
      /\bimport\s+(?:type\s+)?([^;"']*?)\s*from\s*["']next\/font\/(google|local)["']/gu,
    ),
    (m) => ({ clause: m[1]!, kind: m[2]! }),
  );
  return imports.flatMap(({ clause, kind }) => {
    // Any form of `next/font/local` loads a font file of the repo's own.
    if (kind === "local") return ["next/font/local loads a font file"];
    const named = /\{([^}]*)\}/u.exec(clause)?.[1] ?? "";
    const loaded = named
      .split(",")
      .map((n) => n.trim().split(/\s+as\s+/u)[0]!)
      .filter(Boolean);
    // What is left of the clause is a default or a namespace import.
    const whole = clause.replace(/\{[^}]*\}/u, "").replace(/[,\s]/gu, "");
    return [
      ...(whole ? [`next/font/google imports ${whole} whole`] : []),
      ...loaded
        .filter((n) => n !== "IBM_Plex_Mono")
        .map((n) => `next/font/google loads ${n}`),
    ];
  });
};

const FONT_PACKAGE =
  /^(?:@fontsource(?:-variable)?\/|@next\/font$|typeface-|fontsource-)/u;
const FONT_HOST =
  /fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.bunny\.net|use\.fontawesome\.com/u;

/** The package names of a manifest's `dependencies` and `devDependencies`. */
const dependencyNames = (manifest: unknown): string[] =>
  typeof manifest !== "object" || manifest === null
    ? []
    : Object.entries(manifest)
        .filter(([key]) => key === "dependencies" || key === "devDependencies")
        .flatMap(([, deps]) =>
          typeof deps === "object" && deps !== null ? Object.keys(deps) : [],
        );

// ---------------------------------------------------------------------------
// R147: a value printed in a Foundation MDX page equals the token in `globals.css`.
// ---------------------------------------------------------------------------

interface Claim {
  token: string;
  value: string;
  /** 1-based line of the printed value. */
  line: number;
}

const LITERAL = /^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|deg)$|^#[0-9a-f]{3,8}$/iu;

const lineOf = (text: string, index: number): number =>
  text.slice(0, index).split("\n").length;

/**
 * The printed forms read, each pairing a token with a literal beside it:
 * a `variable: '--x', hex: '#...'` swatch; a prose `` `#hex` (name, `--x`) ``;
 * a table row holding a `<code>--x</code>` cell and a whole-literal cell
 * (`680px`, `0.12em`); a `rotate(var(--x))` box labelled `-1°`; a
 * `` `shadow-x` = `4px 4px 0 0 ...` ``; `680px (--x)`; a `<TypeSample token size px>`.
 */
const foundationClaims = (mdx: string): Claim[] => {
  const claims: Claim[] = [];
  const add = (token: string, value: string, index: number) =>
    claims.push({ token, value, line: lineOf(mdx, index) });

  for (const m of mdx.matchAll(
    /variable:\s*'(--[\w-]+)'\s*,\s*hex:\s*'(#[0-9a-fA-F]{3,8})'/gu,
  )) {
    add(m[1]!, m[2]!, m.index);
  }
  for (const m of mdx.matchAll(
    /`(#[0-9a-fA-F]{3,8})`\s*\([^)`]*`(--[\w-]+)`\)/gu,
  )) {
    add(m[2]!, m[1]!, m.index);
  }
  for (const row of mdx.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gu)) {
    const cells = Array.from(
      row[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gu),
      (c) => c[1]!.trim(),
    );
    const token = cells
      .map((c) => /^<code>(--[\w-]+)<\/code>$/u.exec(c)?.[1])
      .find((t) => t !== undefined);
    if (!token) continue;
    for (const cell of cells) {
      if (LITERAL.test(cell)) add(token, cell, row.index);
    }
  }
  for (const m of mdx.matchAll(
    /^.*var\((--rotate-[\w-]+)\).*>(-?[\d.]+)°<.*$/gmu,
  )) {
    add(m[1]!, `${m[2]}deg`, m.index);
  }
  for (const m of mdx.matchAll(/`shadow-([\w-]+)`\s*=\s*`([^`]+)`/gu)) {
    add(`--shadow-${m[1]}`, m[2]!, m.index);
  }
  for (const m of mdx.matchAll(/(\d+px)\s*\((--[\w-]+)\)/gu)) {
    add(m[2]!, m[1]!, m.index);
  }
  for (const tag of typeSampleTags(mdx)) {
    if (tag.token && tag.size) add(tag.token, tag.size, tag.index);
  }
  return claims;
};

/** `--x: value;` declarations of the stylesheet, comments stripped: the last one of a token wins. */
const cssTokens = (css: string): Map<string, string[]> => {
  const tokens = new Map<string, string[]>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  for (const m of clean.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gmu)) {
    tokens.set(m[1]!, [norm(m[2]!)]);
  }
  return tokens;
};

const norm = (value: string): string =>
  value.trim().replace(/\s+/gu, " ").toLowerCase();

/** `1.125rem` and `18px` are the same width: compare lengths in px when both are one. */
const toPx = (value: string): number | null => {
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)$/u.exec(value);
  return m ? Number(m[1]) * (m[2] === "rem" ? 16 : 1) : null;
};

const sameValue = (printed: string, token: string): boolean => {
  const a = toPx(norm(printed));
  const b = toPx(token);
  return a !== null && b !== null ? a === b : norm(printed) === token;
};

const claimBreaks = (
  path: string,
  claims: Claim[],
  tokens: Map<string, string[]>,
): string[] => {
  return claims.flatMap(({ token, value, line }) => {
    const set = tokens.get(token);
    if (!set)
      return [`${path}:${line}: ${token} is not a token of globals.css`];
    return set.some((t) => sameValue(value, t))
      ? []
      : [
          `${path}:${line}: prints ${value} for ${token}, which is ${set.join(" / ")}`,
        ];
  });
};

/** `<TypeSample token size px>` tags, their attributes read by name, in any order. */
const typeSampleTags = (
  mdx: string,
): { token?: string; size?: string; px?: string; index: number }[] =>
  Array.from(mdx.matchAll(/<TypeSample\b([^>]*?)\/?>/gu), (m) => {
    const attributes = Object.fromEntries(
      Array.from(m[1]!.matchAll(/([\w-]+)="([^"]*)"/gu), (a) => [a[1]!, a[2]!]),
    );
    return {
      token: attributes.token,
      size: attributes.size,
      px: attributes.px,
      index: m.index,
    };
  });

/** `<TypeSample size="0.625rem" px="10px">`: the printed px is the rem size times 16. */
const typeSamplePxBreaks = (path: string, mdx: string): string[] => {
  return typeSampleTags(mdx).flatMap((tag) => {
    const size = /^([\d.]+)rem$/u.exec(tag.size ?? "")?.[1];
    const px = /^(\d+)px$/u.exec(tag.px ?? "")?.[1];
    return size && px && Math.round(Number(size) * 16) !== Number(px)
      ? [`${path}:${lineOf(mdx, tag.index)}: ${size}rem is not ${px}px`]
      : [];
  });
};

// ---------------------------------------------------------------------------
// R41: a colour or type token of `globals.css` is named in its Foundation MDX page.
// ---------------------------------------------------------------------------

/**
 * Which Foundation page names which tokens: `--color-*` in Colors, `--text-*` and `--font-*` in
 * Typography. A step's own sub-properties (`--text-label--line-height`) ride on the step.
 */
const FOUNDATION_PAGES: ReadonlyArray<readonly [token: RegExp, page: string]> =
  [
    [/^--color-/u, "Colors.mdx"],
    [/^--(?:text|font)-/u, "Typography.mdx"],
  ];

/** A token counts as named when the page holds it whole: `--color-ink` is not named by `--color-ink-soft`. */
const namesToken = (mdx: string, token: string): boolean =>
  new RegExp(`${token}(?![\\w-])`, "u").test(mdx);

/** `<page>: <token>` for each token of the stylesheet that its Foundation page does not name. */
const unnamedTokens = (css: string, pages: Record<string, string>): string[] =>
  [...cssTokens(css).keys()].flatMap((token) => {
    const page = FOUNDATION_PAGES.find(([prefix]) => prefix.test(token))?.[1];
    return page &&
      !token.slice(2).includes("--") &&
      !namesToken(pages[page] ?? "", token)
      ? [`${page}: ${token}`]
      : [];
  });

// ---------------------------------------------------------------------------
// R224: the jersey torso path is drawn once.
// ---------------------------------------------------------------------------

const torsoPath = (pathsModule: string): string | null => {
  const m = /JERSEY_TORSO_OUTLINE_PATH\s*=\s*"([^"]+)"/u.exec(pathsModule);
  return m ? norm(m[1]!) : null;
};

const torsoRedrawBreaks = (
  files: { path: string; code: string }[],
  fingerprint: string,
): string[] => {
  return files
    .filter(({ code }) => norm(stripComments(code)).includes(fingerprint))
    .map(({ path }) => `${path}: draws the jersey torso path itself`);
};

const jerseySvgBreaks = (files: { path: string; code: string }[]): string[] => {
  return files
    .filter(({ code }) => /<svg\b/u.test(stripComments(code)))
    .flatMap(({ path, code }) => {
      const clean = stripComments(code);
      return [
        ...(/from\s*["']\.\.\/_jersey-paths["']/u.test(clean)
          ? []
          : [`${path}: draws a jersey but does not import ../_jersey-paths`]),
        // The torso `<path>` takes the shared constant; a local path beside an unused import is a redraw.
        ...(/\bd=\{\s*JERSEY_TORSO_FILL_PATH\s*\}/u.test(clean)
          ? []
          : [`${path}: no <path d={JERSEY_TORSO_FILL_PATH}>`]),
      ];
    });
};

/** `<SiteContents>` is rendered once, by the `/inhoud` view; the manila band inside it renders as often. */
const MANILA_PAGE = "app/(main)/inhoud/view.tsx";

const manilaRenderBreaks = (
  files: { path: string; code: string }[],
): string[] => {
  const uses = files
    .filter(({ path }) => !path.startsWith("components/club/SiteContents/"))
    .flatMap(({ path, code }) =>
      Array.from(
        stripComments(code).matchAll(/<SiteContents(?![\w])/gu),
        () => path,
      ),
    );
  return uses.length === 1 && uses[0] === MANILA_PAGE
    ? []
    : [
        `<SiteContents> is rendered ${uses.length} times (${uses.join(", ")}), want once on ${MANILA_PAGE}`,
      ];
};

// ===========================================================================

describe("design rules, on known samples", () => {
  it("R41 reports a colour or type token that its Foundation page does not name", () => {
    const css = `@theme {
      --color-ink: #0a0a0a;
      --color-ink-soft: #1f1f1f;
      --color-fresh: #123456;
      --text-label: 0.6875rem;
      --text-label--line-height: 1;
      --text-fresh: 2rem;
      --font-mono: x;
      --font-weight-fresh: 800;
      --shadow-paper-sm: 4px 4px 0 0 red;
    }`;
    const colors = "<code>--color-ink</code> <code>--color-ink-soft</code>";
    const typography = "<code>--text-label</code> <code>--font-mono</code>";
    expect(
      unnamedTokens(css, {
        "Colors.mdx": colors,
        "Typography.mdx": typography,
      }),
    ).toEqual([
      "Colors.mdx: --color-fresh",
      "Typography.mdx: --text-fresh",
      "Typography.mdx: --font-weight-fresh",
    ]);
    // `--color-ink` is not named by `--color-ink-soft`, a prefix is no mention.
    expect(
      unnamedTokens("--color-ink: #000;", {
        "Colors.mdx": "<code>--color-ink-soft</code>",
        "Typography.mdx": "",
      }),
    ).toEqual(["Colors.mdx: --color-ink"]);
    expect(
      unnamedTokens(css, {
        "Colors.mdx": `${colors} --color-fresh`,
        "Typography.mdx": `${typography} --text-fresh --font-weight-fresh`,
      }),
    ).toEqual([]);
  });

  it("R143 reports manila outside the allow list and a count that is not the entry's", () => {
    const site = "components/club/SiteContents/SiteContents.tsx";
    const one = { path: site, code: '<section className="bg-manila">' };
    expect(manilaBreaks([one])).toEqual([]);
    expect(manilaBreaks([])).toHaveLength(1);
    expect(
      manilaBreaks([
        one,
        { path: "app/x/page.tsx", code: '<div className="bg-manila">' },
      ]),
    ).toEqual(["app/x/page.tsx: manila outside the allow list"]);
    expect(
      manilaBreaks([
        {
          path: site,
          code: '<a className="bg-manila"/><b className="md:bg-manila/50"/>',
        },
      ]),
    ).toHaveLength(1);
    expect(
      manilaBreaks([
        one,
        { path: "a.tsx", code: "const c = 'var(--color-manila)';" },
      ]),
    ).toHaveLength(1);
    expect(
      manilaBreaks([
        one,
        { path: "a.tsx", code: "// bg-manila\nconst c = 'bg-manilas';" },
      ]),
    ).toEqual([]);
  });

  it("R144 reports html or body without overflow-x-clip or with overflow-x-hidden", () => {
    const doc = (html: string, body: string) =>
      `<html lang="nl" // comment with > inside\n className=${html}><head/><body className=${body}>x</body></html>`;
    expect(
      rootOverflowBreaks(
        doc("{`${f.variable} overflow-x-clip`}", '"flex overflow-x-clip"'),
      ),
    ).toEqual([]);
    expect(
      rootOverflowBreaks(doc("{`${f.variable} overflow-x-clip`}", '"flex"')),
    ).toEqual(["<body> has no overflow-x-clip"]);
    expect(
      rootOverflowBreaks(doc('"overflow-x-hidden"', '"overflow-x-clip"')),
    ).toEqual([
      "<html> has no overflow-x-clip",
      "<html> has overflow-x-hidden",
    ]);
    expect(
      rootOverflowBreaks(
        doc('"overflow-x-clip"', '{"overflow-x-clip overflow-x-hidden"}'),
      ),
    ).toEqual(["<body> has overflow-x-hidden"]);
    // A token, not a substring.
    expect(
      rootOverflowBreaks(doc('"overflow-x-clipped"', '"overflow-x-clip"')),
    ).toEqual(["<html> has no overflow-x-clip"]);
    expect(rootOverflowBreaks("<div/>")).toEqual([
      "<html> not found",
      "<body> not found",
    ]);
  });

  it("R145 reports an accessible name on an artefact, in every attribute shape", () => {
    expect(
      artefactNameBreaks("a.tsx", '<JerseyShirt aria-label="x" />'),
    ).toHaveLength(1);
    expect(
      artefactNameBreaks("a.tsx", "<SubjectAvatar alt={name} size={4} />"),
    ).toHaveLength(1);
    expect(
      artefactNameBreaks(
        "a.tsx",
        "<SubjectAvatarCluster title='x' onClick={() => a > b} />",
      ),
    ).toHaveLength(1);
    expect(
      artefactNameBreaks(
        "a.tsx",
        '<JerseyShirt\n  letter="A"\n  aria-labelledby="y"\n/>',
      ),
    ).toHaveLength(1);
    expect(
      artefactNameBreaks(
        "a.tsx",
        '<JerseyShirt onClick={() => x > 1} aria-label="x" />',
      ),
    ).toHaveLength(1);
    expect(
      artefactNameBreaks("a.tsx", '<JerseyShirt letter="A" aria-hidden />'),
    ).toEqual([]);
    expect(
      artefactNameBreaks(
        "a.tsx",
        '<SubjectAvatars alt="x" /><JerseyShirtX aria-label="y" />',
      ),
    ).toEqual([]);
    expect(
      artefactNameBreaks(
        "a.tsx",
        '<Button aria-label="x"><JerseyShirt /></Button>',
      ),
    ).toEqual([]);
    expect(
      artefactPropBreaks("J.tsx", "interface P { alt?: string }"),
    ).toHaveLength(1);
    expect(
      artefactPropBreaks("J.tsx", 'interface P { "aria-label"?: string }'),
    ).toHaveLength(1);
    expect(
      artefactPropBreaks("J.tsx", "interface P { title?: string }"),
    ).toHaveLength(1);
    expect(
      artefactPropBreaks("J.tsx", "interface P { titleCase?: string }"),
    ).toEqual([]);
    expect(
      artefactPropBreaks(
        "J.tsx",
        "// alt: string\ninterface P { letter: string }",
      ),
    ).toEqual([]);
  });

  it("R146 reports a face outside Freight and IBM Plex Mono, a font loader and a font package", () => {
    expect(
      unknownFamilies(
        '"freight-sans-pro", "Freight Sans Fallback", -apple-system, sans-serif',
      ),
    ).toEqual([]);
    expect(
      unknownFamilies(
        'var(--font-ibm-plex-mono, "IBM Plex Mono"), "Consolas", monospace',
      ),
    ).toEqual([]);
    expect(
      unknownFamilies("var(--font-ibm-plex-mono), ui-monospace, monospace"),
    ).toEqual([]);
    expect(unknownFamilies('"Montserrat", sans-serif')).toEqual(["montserrat"]);
    expect(
      unknownFamilies('"freight-sans-pro", Inter, "Playfair Display", serif'),
    ).toEqual(["inter", "playfair display"]);
    expect(
      fontDeclarations(
        "a { font-family: Inter, serif; }\n/* font-family: Zzz; */\n@theme { --font-body: Lato; --font-*: initial; --font-x: var(--y); --cc-font-family: Lato; }",
      ),
    ).toEqual(["Inter, serif", "Lato", "initial", "Lato"]);
    // A weight, size or feature token is not a typeface.
    expect(
      fontDeclarations(
        "@theme { --text-label--font-weight: 600; --font-weight-bold: 700; --font-size-x: 1rem; --font-feature-settings-x: 'a'; --text-x--font-variation-settings: 'wght' 3; }",
      ),
    ).toEqual([]);
    expect(
      fontLoaderBreaks('import { IBM_Plex_Mono } from "next/font/google";'),
    ).toEqual([]);
    expect(
      fontLoaderBreaks(
        'import { IBM_Plex_Mono, Inter } from "next/font/google";',
      ),
    ).toEqual(["next/font/google loads Inter"]);
    expect(
      fontLoaderBreaks(
        'import localFont from "next/font/local";\nimport { x } from "next/font/local";\nimport * as l from "next/font/local";',
      ),
    ).toEqual(Array(3).fill("next/font/local loads a font file"));
    expect(fontLoaderBreaks('import google from "next/font/google";')).toEqual([
      "next/font/google imports google whole",
    ]);
    expect(
      fontLoaderBreaks('import * as fonts from "next/font/google";'),
    ).toEqual(["next/font/google imports *asfonts whole"]);
    expect(
      fontLoaderBreaks(
        'import Def, { IBM_Plex_Mono as Plex } from "next/font/google";',
      ),
    ).toEqual(["next/font/google imports Def whole"]);
    expect(
      fontLoaderBreaks(
        'import {\n  IBM_Plex_Mono,\n  Inter as I,\n} from "next/font/google";',
      ),
    ).toEqual(["next/font/google loads Inter"]);
    expect(fontLoaderBreaks('// import x from "next/font/local"')).toEqual([]);
    expect(FONT_PACKAGE.test("@fontsource/inter")).toBe(true);
    expect(FONT_PACKAGE.test("@fontsource-variable/inter")).toBe(true);
    expect(FONT_PACKAGE.test("fontsource-roboto")).toBe(true);
    expect(FONT_PACKAGE.test("@next/font")).toBe(true);
    expect(FONT_PACKAGE.test("@next/third-parties")).toBe(false);
    expect(
      FONT_HOST.test(
        '<link href="https://fonts.googleapis.com/css2?family=Inter">',
      ),
    ).toBe(true);
    expect(FONT_HOST.test('<link href="https://use.typekit.net/x.css">')).toBe(
      false,
    );
  });

  it("R147 reports a printed value that differs from its token, in every printed form", () => {
    const css = `@theme {
  --color-cream: #f5f1e6;
  --container-prose: 680px; /* reading */
  --text-label--letter-spacing: 0.08em;
  --rotate-lean-a: -1deg;
  --shadow-paper-sm: 4px 4px 0 0 var(--color-ink);
  --text-label: 0.6875rem; /* 11px */
}`;
    const tokens = cssTokens(css);
    const printed = {
      swatchBad:
        "{ name: 'cream', variable: '--color-cream', hex: '#f5f1e7' },",
      swatchOk: "{ name: 'cream', variable: '--color-cream', hex: '#F5F1E6' },",
      proseBad: "- **Text:** `#f5f1e7` (cream, `--color-cream`) on ink",
      rowBad:
        "<tr><td><code>--container-prose</code></td><td>700px</td><td>x</td></tr>",
      rowOk:
        "<tr><td>Reading</td><td>680px</td><td><code>--container-prose</code></td><td>why</td></tr>",
      rotateBad:
        "<div style={{ transform: 'rotate(var(--rotate-lean-a))' }}>-2°</div>",
      shadowBad: "(`shadow-paper-sm` = `3px 3px 0 0 var(--color-ink)`)",
      widthBad: "<div>prose · 700px (--container-prose)</div>",
      sampleBad: '<TypeSample token="--text-label" size="0.7rem" px="11px" />',
      stale: "<tr><td><code>--text-removed</code></td><td>2px</td></tr>",
    };
    const count = (mdx: string) =>
      claimBreaks("x.mdx", foundationClaims(mdx), tokens).length;
    for (const [name, mdx] of Object.entries(printed)) {
      expect(count(mdx), name).toBe(name.endsWith("Ok") ? 0 : 1);
    }
    expect(foundationClaims(printed.rotateBad)).toEqual([
      { token: "--rotate-lean-a", value: "-2deg", line: 1 },
    ]);
    // A cell with prose around the number is not a literal: it is not compared.
    expect(
      count(
        "<tr><td><code>--container-prose</code></td><td>about 700px</td></tr>",
      ),
    ).toBe(0);
    expect(
      typeSamplePxBreaks(
        "x.mdx",
        '<TypeSample token="--a" size="0.625rem" px="12px" />',
      ),
    ).toHaveLength(1);
    expect(
      typeSamplePxBreaks(
        "x.mdx",
        '<TypeSample token="--a" size="0.625rem" px="10px" />',
      ),
    ).toEqual([]);
  });

  it("R224 reports a redrawn torso path and a jersey that does not import the shared module", () => {
    const fingerprint = torsoPath(
      'export const JERSEY_TORSO_OUTLINE_PATH =\n  "M 30 300  L 40 168 Q 60 138 110 130";',
    )!;
    expect(fingerprint).toBe("m 30 300 l 40 168 q 60 138 110 130");
    expect(torsoPath("export const X = 1;")).toBeNull();
    expect(
      torsoRedrawBreaks(
        [
          {
            path: "J.tsx",
            code: '<path d="M 30 300 L 40 168 Q 60 138 110 130" />',
          },
        ],
        fingerprint,
      ),
    ).toHaveLength(1);
    expect(
      torsoRedrawBreaks(
        [
          {
            path: "J.tsx",
            code: "// M 30 300 L 40 168 Q 60 138 110 130\nconst a = 1;",
          },
        ],
        fingerprint,
      ),
    ).toEqual([]);
    expect(
      jerseySvgBreaks([{ path: "J.tsx", code: "<svg><path d={a} /></svg>" }]),
    ).toEqual([
      "J.tsx: draws a jersey but does not import ../_jersey-paths",
      "J.tsx: no <path d={JERSEY_TORSO_FILL_PATH}>",
    ]);
    expect(
      jerseySvgBreaks([
        {
          path: "J.tsx",
          code: 'import { JERSEY_TORSO_FILL_PATH } from "../_jersey-paths";\n<svg><path d={JERSEY_TORSO_FILL_PATH} /></svg>',
        },
      ]),
    ).toEqual([]);
  });
  it("R143 reports <SiteContents> rendered twice or on another page", () => {
    const page = (code: string) => ({ path: MANILA_PAGE, code });
    expect(manilaRenderBreaks([page("<SiteContents groups={g} />")])).toEqual(
      [],
    );
    expect(
      manilaRenderBreaks([
        page("<SiteContents groups={a} /><SiteContents groups={b} />"),
      ]),
    ).toHaveLength(1);
    expect(
      manilaRenderBreaks([
        page("<SiteContents groups={a} />"),
        {
          path: "app/(main)/other/page.tsx",
          code: "<SiteContents groups={a} />",
        },
      ]),
    ).toHaveLength(1);
    expect(manilaRenderBreaks([])).toHaveLength(1);
    // The analytics shell has its own name; the component's own folder is not a call site.
    expect(
      manilaRenderBreaks([
        page(
          "<SiteContentsAnalytics><SiteContents groups={g} /></SiteContentsAnalytics>",
        ),
        {
          path: "components/club/SiteContents/SiteContents.tsx",
          code: "<SiteContents />",
        },
      ]),
    ).toEqual([]);
  });

  it("R144 reads every document branch and a responsive overflow-x-hidden", () => {
    const branch = (html: string, body: string) =>
      `<html className="${html}"><body className="${body}">x</body></html>`;
    const two = (second: string) =>
      `const A = () => ${branch("overflow-x-clip", "overflow-x-clip")};\nconst B = () => ${second};`;
    expect(
      rootOverflowBreaks(two(branch("overflow-x-clip", "overflow-x-clip"))),
    ).toEqual([]);
    expect(
      rootOverflowBreaks(two(branch("overflow-x-clip", "overflow-x-hidden"))),
    ).toEqual([
      "<body> has no overflow-x-clip",
      "<body> has overflow-x-hidden",
    ]);
    expect(
      rootOverflowBreaks(
        branch("overflow-x-clip md:overflow-x-hidden", "overflow-x-clip"),
      ),
    ).toEqual(["<html> has overflow-x-hidden"]);
    // A clip that only starts at a breakpoint is not the bare utility.
    expect(
      rootOverflowBreaks(branch("md:overflow-x-clip", "overflow-x-clip")),
    ).toEqual(["<html> has no overflow-x-clip"]);
  });

  it("R146 reads a stylesheet's last declaration, a font shorthand and a system face picked first", () => {
    // `}` closes the last declaration: the `;` is optional.
    expect(fontDeclarations("article { font-family: Inter }")).toEqual([
      "Inter",
    ]);
    expect(fontDeclarations("a { font-family: Inter; color: red }")).toEqual([
      "Inter",
    ]);
    // The shorthand carries a family list after the size.
    expect(
      fontDeclarations('a { font: 1rem "Comic Sans MS", sans-serif; }'),
    ).toEqual(['"Comic Sans MS", sans-serif']);
    expect(
      fontDeclarations("a { font: italic 700 1rem/1.5 Inter, serif }"),
    ).toEqual(["Inter, serif"]);
    expect(
      fontDeclarations("a { font: 12px sans-serif }").flatMap(unknownFamilies),
    ).toEqual([]);
    expect(
      fontDeclarations('a { font: 1rem "Comic Sans MS", sans-serif }').flatMap(
        unknownFamilies,
      ),
    ).toEqual(["comic sans ms"]);
    expect(
      fontDeclarations(
        "a { font-weight: 700; font-size: 1rem; font-display: swap }",
      ),
    ).toEqual([]);
    // A system face is a fallback; as the first face it is the one selected.
    expect(unknownFamilies("Georgia, serif")).toEqual(["georgia (first)"]);
    expect(unknownFamilies('"freight-display-pro", georgia, serif')).toEqual(
      [],
    );
    expect(
      unknownFamilies("var(--font-ibm-plex-mono), ui-monospace, monospace"),
    ).toEqual([]);
    expect(unknownFamilies("inherit")).toEqual([]);
  });

  it("R147 reads rows with attributes, TypeSample in any attribute order, clamp sizes and the winning declaration", () => {
    const css = `@theme {
  --container-prose: 680px;
  --container-prose: 700px;
  --text-display-sm: clamp(1.25rem, 1rem + 1vw, 1.5rem);
  --text-label: 0.6875rem;
}`;
    const tokens = cssTokens(css);
    const count = (mdx: string) =>
      claimBreaks("x.mdx", foundationClaims(mdx), tokens).length;
    // The older declaration of a token does not win.
    expect(
      count("<tr><td><code>--container-prose</code></td><td>680px</td></tr>"),
    ).toBe(1);
    expect(
      count("<tr><td><code>--container-prose</code></td><td>700px</td></tr>"),
    ).toBe(0);
    // A row with attributes is read too.
    expect(
      count(
        '<tr className="x"><td className="y"><code>--container-prose</code></td><td>680px</td></tr>',
      ),
    ).toBe(1);
    expect(
      count(
        '<tr className="x"><td><code>--container-prose</code></td><td className="y">700px</td></tr>',
      ),
    ).toBe(0);
    // Attributes by name: the order does not hide the wrong px.
    const sample =
      '<TypeSample px="12px" size="0.625rem" token="--text-label" />';
    expect(typeSampleTags(sample)).toEqual([
      { token: "--text-label", size: "0.625rem", px: "12px", index: 0 },
    ]);
    expect(typeSamplePxBreaks("x.mdx", sample)).toHaveLength(1);
    expect(
      count('<TypeSample px="11px" size="0.7rem" token="--text-label" />'),
    ).toBe(1);
    expect(
      count('<TypeSample px="11px" size="0.6875rem" token="--text-label" />'),
    ).toBe(0);
    // A responsive size is compared as text.
    expect(
      count(
        '<TypeSample token="--text-display-sm" size="clamp(1.25rem, 1rem + 1vw, 1.5rem)" px="20-24px" />',
      ),
    ).toBe(0);
    expect(
      count(
        '<TypeSample token="--text-display-sm" size="clamp(1.25rem, 1rem + 1vw, 1.75rem)" px="20-24px" />',
      ),
    ).toBe(1);
  });

  it("R145 reads an object spread's keys", () => {
    expect(
      artefactNameBreaks(
        "a.tsx",
        '<JerseyShirt letter="A" {...{ "aria-label": "Home" }} />',
      ),
    ).toEqual(["a.tsx: <JerseyShirt> takes aria-label"]);
    expect(
      artefactNameBreaks(
        "a.tsx",
        "<SubjectAvatar {...{ alt: name, size: 4 }} />",
      ),
    ).toEqual(["a.tsx: <SubjectAvatar> takes alt"]);
    expect(
      artefactNameBreaks(
        "a.tsx",
        "<JerseyShirt {...{ letter: 'A' }} {...props} />",
      ),
    ).toEqual([]);
  });

  it("R224 reports a torso <path> that does not take the shared constant", () => {
    const shared =
      'import { JERSEY_TORSO_FILL_PATH } from "../_jersey-paths";\n';
    expect(
      jerseySvgBreaks([
        {
          path: "J.tsx",
          code: `${shared}<svg><path d={JERSEY_TORSO_FILL_PATH} /></svg>`,
        },
      ]),
    ).toEqual([]);
    // The import stays, the torso is drawn by hand with other coordinates.
    expect(
      jerseySvgBreaks([
        {
          path: "J.tsx",
          code: `${shared}<svg><path d="M 30 300 L 44 168" /></svg>`,
        },
      ]),
    ).toEqual(["J.tsx: no <path d={JERSEY_TORSO_FILL_PATH}>"]);
  });
});

describe("design rules, on the real tree", () => {
  const read = (rel: string) => readFileSync(resolve(webDir, rel), "utf8");
  // Read once, here: the describe body runs at collection time.
  const sources = globSync("**/*.{ts,tsx}", { cwd: srcDir })
    .filter(
      (p) =>
        !p.split("/").includes("__tests__") &&
        !/\.(?:test|stories)\.[jt]sx?$/u.test(p),
    )
    .sort()
    .map((path) => ({
      path,
      code: readFileSync(resolve(srcDir, path), "utf8"),
    }));

  it("reads the source tree (a scan of nothing proves nothing)", () => {
    expect(sources.length).toBeGreaterThan(500);
  });

  it("bg-manila is used once, on one index page (R143)", () => {
    expect(manilaBreaks(sources)).toEqual([]);
    expect(manilaRenderBreaks(sources)).toEqual([]);
  });

  it("html and body both carry overflow-x-clip, never overflow-x-hidden (R144)", () => {
    expect(rootOverflowBreaks(read("src/app/root-document.tsx"))).toEqual([]);
  });

  it("no artefact takes an accessible name (R145)", () => {
    const users = globSync("**/*.tsx", { cwd: srcDir })
      .filter(
        (p) => !/\.test\.tsx$/u.test(p) && !p.split("/").includes("__tests__"),
      )
      .map((path) => ({
        path,
        code: readFileSync(resolve(srcDir, path), "utf8"),
      }));
    expect(
      users.filter((f) => /<(?:JerseyShirt|SubjectAvatar)/u.test(f.code))
        .length,
    ).toBeGreaterThan(20);
    expect(users.flatMap((f) => artefactNameBreaks(f.path, f.code))).toEqual(
      [],
    );
    const components = [
      "components/design-system/JerseyShirt/JerseyShirt.tsx",
      "components/design-system/SubjectAvatar/SubjectAvatar.tsx",
      "components/design-system/SubjectAvatar/SubjectAvatarCluster.tsx",
    ];
    expect(
      components.flatMap((p) => artefactPropBreaks(p, read(`src/${p}`))),
    ).toEqual([]);
  });

  it("Freight (Typekit) and IBM Plex Mono are the whole typeface set (R146)", () => {
    const stylesheets = [
      "src/app/globals.css",
      ...globSync(".storybook/fonts/**/*.css", { cwd: webDir }),
    ];
    const declarations = stylesheets.flatMap((p) => fontDeclarations(read(p)));
    expect(declarations.length).toBeGreaterThan(8);
    expect(declarations.flatMap(unknownFamilies)).toEqual([]);
    // The share cards' stacks are string constants, not CSS.
    const share = read("src/components/share/constants.ts");
    const stacks = Array.from(
      share.matchAll(/_FONT[^=]*=\s*(["'])(.*?)\1/gu),
      (m) => m[2]!,
    );
    expect(stacks).toHaveLength(3);
    expect(stacks.flatMap(unknownFamilies)).toEqual([]);

    expect(sources.flatMap((f) => fontLoaderBreaks(f.code))).toEqual([]);
    expect(sources.some((f) => /next\/font\/google/u.test(f.code))).toBe(true);

    const dependencies = dependencyNames(JSON.parse(read("package.json")));
    expect(dependencies.length).toBeGreaterThan(20);
    expect(dependencies.filter((d) => FONT_PACKAGE.test(d))).toEqual([]);
    const hosts = [
      "src/app/root-document.tsx",
      "src/app/globals.css",
      ".storybook/preview-head.html",
    ];
    expect(hosts.filter((p) => FONT_HOST.test(read(p)))).toEqual([]);
  });

  it("a value printed in a Foundation MDX page equals the token in globals.css (R147)", () => {
    const tokens = cssTokens(read("src/app/globals.css"));
    const pages = globSync("src/stories/foundation/*.mdx", {
      cwd: webDir,
    }).sort();
    expect(pages.length).toBeGreaterThanOrEqual(6);
    const claims = pages.map((p) => ({
      path: p,
      claims: foundationClaims(read(p)),
    }));
    // Every printed form is read at least once, so a form that stopped matching shows here.
    const total = claims.flatMap((c) => c.claims);
    expect(total.length).toBeGreaterThan(40);
    for (const form of [
      /^--color-/u,
      /^--container-/u,
      /^--rotate-/u,
      /^--shadow-/u,
      /letter-spacing$/u,
      /^--text-label$/u,
    ]) {
      expect(
        total.some((c) => form.test(c.token)),
        String(form),
      ).toBe(true);
    }
    expect(
      claims.flatMap((c) => claimBreaks(c.path, c.claims, tokens)),
    ).toEqual([]);
    expect(pages.flatMap((p) => typeSamplePxBreaks(p, read(p)))).toEqual([]);
  });

  it("every colour and type token of globals.css is named in its Foundation page (R41)", () => {
    const css = read("src/app/globals.css");
    // A scan of nothing proves nothing: the stylesheet declares dozens of each.
    const tokens = [...cssTokens(css).keys()];
    expect(
      tokens.filter((t) => t.startsWith("--color-")).length,
    ).toBeGreaterThan(15);
    expect(
      tokens.filter((t) => t.startsWith("--text-")).length,
    ).toBeGreaterThan(15);
    expect(
      unnamedTokens(css, {
        "Colors.mdx": read("src/stories/foundation/Colors.mdx"),
        "Typography.mdx": read("src/stories/foundation/Typography.mdx"),
      }),
    ).toEqual([]);
  });

  it("the jersey torso path is drawn once and every jersey imports it (R224)", () => {
    const pathsFile = "components/design-system/_jersey-paths.ts";
    const fingerprint = torsoPath(read(`src/${pathsFile}`));
    expect(fingerprint).not.toBeNull();
    expect(
      torsoRedrawBreaks(
        sources.filter((f) => f.path !== pathsFile),
        fingerprint!,
      ),
    ).toEqual([]);
    const jerseys = sources.filter((f) =>
      /^components\/design-system\/(?:JerseyShirt|JerseyIllustration)\//u.test(
        f.path,
      ),
    );
    expect(jerseys.filter((f) => /<svg\b/u.test(f.code)).length).toBe(2);
    expect(jerseySvgBreaks(jerseys)).toEqual([]);
  });
});
