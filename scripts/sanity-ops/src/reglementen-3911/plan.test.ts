import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DOCUMENTS,
  GROUPS,
  META_DESCRIPTION,
  PAGE_ID,
  PAGE_SLUG,
  assetIdFor,
  buildPage,
  canonical,
  decide,
  preflight,
  type Block,
  type PageDoc,
} from "./plan";

const assets = Object.fromEntries(
  DOCUMENTS.map((d) => [d.key, assetIdFor(`sha-${d.key}`)]),
);
const page = buildPage(assets);

const textOf = (b: { children?: { text: string }[] }): string =>
  (b.children ?? []).map((c) => c.text).join("");

interface Card {
  title: string;
  audience: string;
  intro: Block[];
  file: { asset: { _ref: string } };
  pageCount: number;
  extra?: Block[];
}
interface Group {
  _type: "documentGroup";
  title: string;
  documents: Card[];
}
const groups = page.body.filter(
  (b): b is Group => (b as { _type: string })._type === "documentGroup",
);

describe("buildPage", () => {
  it("is the Page `reglementen` with the meta description", () => {
    expect(page._id).toBe(PAGE_ID);
    expect(page.title).toBe("Reglementen en beleid");
    expect(page.slug).toEqual({ _type: "slug", current: PAGE_SLUG });
    expect(page.metaDescription).toBe(META_DESCRIPTION);
    expect(META_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("builds the body in order: intro, the API box, the index line, three groups", () => {
    expect(page.body.map((b) => (b as { _type: string })._type)).toEqual([
      "block",
      "infoBox",
      "block",
      "documentGroup",
      "documentGroup",
      "documentGroup",
    ]);
  });

  it("holds eight cards in groups of 3, 4 and 1, each with its PDF and page count", () => {
    expect(groups.map((g) => g.documents.length)).toEqual([3, 4, 1]);
    const cards = groups.flatMap((g) => g.documents);
    expect(cards).toHaveLength(8);
    expect(cards.map((c) => c.pageCount)).toEqual([1, 4, 1, 4, 1, 3, 34, 6]);
    expect(cards.map((c) => c.file.asset._ref)).toEqual(
      DOCUMENTS.map((d) => assets[d.key]),
    );
  });

  it("puts the ethische code in the integriteit card only: heading, lead, 10 bullets, closing paragraph", () => {
    const cards = groups.flatMap((g) => g.documents);
    expect(cards.filter((c) => c.extra).map((c) => c.title)).toEqual([
      "Integriteit en grensoverschrijdend gedrag",
    ]);
    const extra = cards.find((c) => c.extra)!.extra!;
    expect(extra[0]).toMatchObject({ style: "h4" });
    expect(extra.filter((b) => b.listItem === "bullet")).toHaveLength(10);
    expect(textOf(extra.at(-1)!)).toMatch(/^Loyaal zijn betekent/);
  });

  it("keeps a link as a markDef on its span, in the blessures intro", () => {
    const blessures = groups[1]!.documents[1]!;
    const intro = blessures.intro[0]!;
    expect(intro.markDefs).toEqual([
      {
        _key: "blessures-en-revalidatie-intro-l1",
        _type: "link",
        href: "/hulp#sportongeval",
      },
    ]);
    expect(intro.children.find((c) => c.marks.length > 0)).toMatchObject({
      text: "zo doe je dat",
      marks: ["blessures-en-revalidatie-intro-l1"],
    });
    expect(textOf(intro).endsWith("zo doe je dat.")).toBe(true);
  });

  it("sets the closing call to action as written in page.md", () => {
    expect(page.closingCta).toEqual({
      heading: "Staat je vraag er niet bij?",
      emphasis: "er niet bij",
      lead: "Op de hulppagina vind je altijd de juiste persoon.",
      buttonLabel: "Naar de hulppagina",
      href: "/hulp",
    });
    expect(page.closingCta.heading).toContain(page.closingCta.emphasis);
  });

  it("refuses a document with no uploaded file", () => {
    expect(() => buildPage({})).toThrow(/No file asset/);
  });

  it("keeps every audience label short enough for one line (max 40)", () => {
    for (const d of DOCUMENTS)
      expect(d.audience.length).toBeLessThanOrEqual(40);
  });
});

/** The copy of page.md as plain strings: markdown marks and directives gone. */
const pageMdTexts = (): string[] => {
  const md = readFileSync(
    new URL(
      "../../../../docs/editorial/reglementen-en-beleid/page.md",
      import.meta.url,
    ),
    "utf8",
  );
  return (
    md
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("<!--") && !l.startsWith("# "))
      // the CTA band is a list of directives, checked above against literals
      .filter(
        (l) => !l.startsWith("[CTA band]") && !/^- (Titel|Regel|Knop):/.test(l),
      )
      .filter((l) => !l.startsWith("[Download:"))
      .map((l) => l.replace(/^#{2,4} /, "").replace(/^- /, ""))
      .map((l) => l.replace(/^\[Voor wie: (.*)\]$/, "$1"))
      .map((l) =>
        l.replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"),
      )
  );
};

describe("the copy matches page.md word for word", () => {
  const built = new Set<string>([
    ...page.body.flatMap((b) => {
      const x = b as Record<string, unknown>;
      if (x._type === "block") return [textOf(x as unknown as Block)];
      if (x._type === "infoBox")
        return [x.headline as string, ...(x.body as Block[]).map(textOf)];
      return [];
    }),
    ...GROUPS.flatMap((g) => [
      g.title,
      ...g.documents.flatMap((d) => [
        d.title,
        d.audience,
        ...(d.extra
          ? [d.extra.heading, d.extra.lead, ...d.extra.bullets, d.extra.after]
          : []),
      ]),
    ]),
    ...groups.flatMap((g) => g.documents.flatMap((c) => c.intro.map(textOf))),
  ]);

  it("finds every line of page.md in the built page", () => {
    const missing = pageMdTexts().filter((t) => !built.has(t));
    expect(missing).toEqual([]);
  });

  it("finds a non-trivial number of lines (the reader itself works)", () => {
    expect(pageMdTexts().length).toBeGreaterThan(30);
  });
});

describe("decide (idempotence)", () => {
  const stored = (doc: PageDoc): Record<string, unknown> => ({
    ...doc,
    _rev: "r1",
    _createdAt: "2026-12-03T00:00:00Z",
    _updatedAt: "2026-12-03T00:00:00Z",
  });

  it("creates the page when it is absent", () => {
    expect(decide(null, page)).toEqual({ action: "create" });
  });

  it("changes nothing on a second run: the page as written reads unchanged", () => {
    expect(decide(stored(page), buildPage(assets))).toEqual({
      action: "unchanged",
    });
  });

  it("ignores key order and the system fields the dataset adds", () => {
    const reordered = JSON.parse(JSON.stringify(stored(page))) as Record<
      string,
      unknown
    >;
    const { title, ...rest } = reordered;
    expect(decide({ ...rest, title }, page)).toEqual({ action: "unchanged" });
  });

  it("leaves a page an editor changed alone, never overwriting it", () => {
    const edited = { ...stored(page), title: "Reglementen" };
    expect(decide(edited, page)).toEqual({ action: "differs" });
    const otherFile = buildPage({ ...assets, trots: assetIdFor("x") });
    expect(decide(stored(page), { ...otherFile, body: [] })).toEqual({
      action: "differs",
    });
  });

  it("canonical() is order-independent", () => {
    expect(canonical({ a: 1, b: { c: 2, d: 3 } })).toBe(
      canonical({ b: { d: 3, c: 2 }, a: 1 }),
    );
  });
});

describe("preflight", () => {
  it("passes a dataset with the page, or without it", () => {
    expect(preflight({ holders: [] })).toEqual([]);
    expect(preflight({ holders: [PAGE_ID] })).toEqual([]);
  });

  it("refuses a draft or another document holding the slug", () => {
    expect(preflight({ holders: [`drafts.${PAGE_ID}`] })).toHaveLength(1);
    expect(preflight({ holders: ["page-other"] })).toHaveLength(1);
  });
});

describe("assetIdFor", () => {
  it("is Sanity's own file asset id", () => {
    expect(assetIdFor("abc123")).toBe("file-abc123-pdf");
  });
});
