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
  planDownloads,
  stepRefusal,
  preflight,
  type BodyItem,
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
    expect(preflight({ holders: [], downloadsDrafts: [] })).toEqual([]);
    expect(preflight({ holders: [PAGE_ID], downloadsDrafts: [] })).toEqual([]);
  });

  it("refuses a draft or another document holding the slug", () => {
    expect(
      preflight({ holders: [`drafts.${PAGE_ID}`], downloadsDrafts: [] }),
    ).toHaveLength(1);
    expect(
      preflight({ holders: ["page-other"], downloadsDrafts: [] }),
    ).toHaveLength(1);
  });
});

describe("assetIdFor", () => {
  it("is Sanity's own file asset id", () => {
    expect(assetIdFor("abc123")).toBe("file-abc123-pdf");
  });
});

describe("preflight of the downloads page", () => {
  it("refuses a draft or version of the downloads page and says nothing is changed", () => {
    const errors = preflight({
      holders: [],
      downloadsDrafts: ["drafts.page-downloads"],
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Nothing was changed/);
  });
});

// ── The /club/downloads page ────────────────────────────────────────────────
// The fixture is the production body, read 2026-12-04 (keys, labels and file
// assets as they are there).
const row = (key: string, label: string, asset: string): BodyItem => ({
  _key: key,
  _type: "fileAttachment",
  label,
  file: { _type: "file", asset: { _type: "reference", _ref: asset } },
});
const heading = (key: string, text: string): BodyItem => ({
  _key: key,
  _type: "block",
  style: "h2",
  markDefs: [],
  children: [{ _key: `${key}s`, _type: "span", marks: [], text }],
});
const AANGIFTE = "file-bdd77ecc67c132f0f1be9312eb1d54d74c871fa1-pdf";
const PRODUCTION_BODY: BodyItem[] = [
  heading("k137", "Aangiftes"),
  row("k139", "Ongevalsaangifte", AANGIFTE),
  heading("k140", "Reglementen"),
  row(
    "k142",
    "Reglement van Inwendige Orde",
    "file-298e8f805cc43f8961b6c52a4d6c16870e7e7781-pdf",
  ),
  row(
    "k143",
    "De ideale voetbal(groot)ouder",
    "file-5da673a92aa1d754608c1c9391a8038bf5725e29-pdf",
  ),
  heading("jeugd-h2", "Jeugdwerking"),
  row(
    "jeugd-f0",
    "Intern reglement jeugd",
    "file-671285d14926a5c7c2b5566ff05d98342316319d-pdf",
  ),
  row(
    "jeugd-f1",
    "Trots op 55",
    "file-a9a940651ca72585a7632f87d60a861e964b78ac-pdf",
  ),
  row(
    "jeugd-f2",
    "Opleidingsvisie jeugd",
    "file-e184f3b28384be3500648c2b824f43c99e9056bb-pdf",
  ),
  row(
    "jeugd-f3",
    "Lifestyle- en gezondheidsbeleid",
    "file-70b3f858516476028e45843276e23e27fe20dfbe-pdf",
  ),
  row(
    "jeugd-f4",
    "Integriteit en grensoverschrijdend gedrag (API)",
    "file-11920e933f5448f169acafe55d70077463d5870c-pdf",
  ),
  row(
    "jeugd-f5",
    "Blessures en revalidatie",
    "file-589d8446825c2e668e1b9b4e64376a9772bf432a-pdf",
  ),
];
const STAGING_BODY = PRODUCTION_BODY.slice(0, 5);
const POLICY_ASSETS = new Set(
  PRODUCTION_BODY.filter(
    (i) => i._key !== "k139" && i._type === "fileAttachment",
  ).map((i) => i.file!.asset!._ref!),
);
const downloads = (body: BodyItem[]) => ({
  _id: "page-downloads",
  _rev: "r1",
  body,
});
const planned = (body: BodyItem[], assets = POLICY_ASSETS) => {
  const plan = planDownloads(downloads(body), assets);
  if (plan.action !== "update") throw new Error("expected an update");
  return plan;
};

describe("planDownloads", () => {
  it("keeps Aangiftes and the ongevalsaangifte, drops the 8 policy rows and both headings, adds the link line first", () => {
    const plan = planned(PRODUCTION_BODY);
    expect(plan.body.map((b) => b._key)).toEqual([
      "reglementen-link",
      "k137",
      "k139",
    ]);
    expect(plan.body.find((b) => b._key === "k139")).toEqual(
      PRODUCTION_BODY[1],
    );
    expect(plan.rev).toBe("r1");
  });

  it("adds a normal paragraph whose one span is the internal link", () => {
    const line = planned(PRODUCTION_BODY).body[0]!;
    expect(line).toMatchObject({ _type: "block", style: "normal" });
    expect(line.markDefs).toEqual([
      { _key: "reglementen-link-l1", _type: "link", href: "/club/reglementen" },
    ]);
    expect(line.children).toEqual([
      {
        _key: "reglementen-link-s1",
        _type: "span",
        marks: ["reglementen-link-l1"],
        text: "Reglementen en beleid",
      },
    ]);
  });

  it("works on staging's shorter body too (2 policy rows)", () => {
    const plan = planned(STAGING_BODY);
    expect(plan.body.map((b) => b._key)).toEqual([
      "reglementen-link",
      "k137",
      "k139",
    ]);
  });

  it("matches rows by file asset or label, never by position", () => {
    const shuffled = [...PRODUCTION_BODY].reverse();
    expect(
      planned(shuffled)
        .body.filter((b) => b._type === "fileAttachment")
        .map((b) => b._key),
    ).toEqual(["k139"]);
    // by asset alone (label edited) and by label alone (asset replaced)
    const relabelled = PRODUCTION_BODY.map((b) =>
      b._key === "k142" ? { ...b, label: "RIO" } : b,
    );
    expect(planned(relabelled).body.map((b) => b._key)).not.toContain("k142");
    const reuploaded = PRODUCTION_BODY.map((b) =>
      b._key === "k143"
        ? { ...b, file: { asset: { _ref: "file-other-pdf" } } }
        : b,
    );
    expect(planned(reuploaded).body.map((b) => b._key)).not.toContain("k143");
  });

  it("leaves anything else alone and lists it: an unknown row stays, and so does the heading above it", () => {
    const withExtra = [
      ...PRODUCTION_BODY.slice(0, 6),
      row("x1", "Iets anders", "file-else-pdf"),
      ...PRODUCTION_BODY.slice(6),
    ];
    const plan = planned(withExtra);
    expect(plan.body.map((b) => b._key)).toEqual([
      "reglementen-link",
      "k137",
      "k139",
      "jeugd-h2",
      "x1",
    ]);
    expect(plan.kept.join("\n")).toContain("Iets anders");
    expect(plan.before.filter((l) => l.endsWith("← removed"))).toHaveLength(9);
  });

  it("prints before and after rows", () => {
    const plan = planned(PRODUCTION_BODY);
    expect(plan.before).toHaveLength(12);
    expect(plan.before[0]).toBe("h2    Aangiftes");
    expect(plan.before[2]).toMatch(/Reglementen.*← removed/);
    expect(plan.after).toEqual([
      "text   Reglementen en beleid  → /club/reglementen",
      "h2    Aangiftes",
      `file  Ongevalsaangifte  ${AANGIFTE}`,
    ]);
  });

  it("is idempotent: the planned body plans to nothing to do", () => {
    const plan = planned(PRODUCTION_BODY);
    const again = planDownloads(
      { ...downloads(plan.body), _rev: "r2" },
      POLICY_ASSETS,
    );
    expect(again.action).toBe("unchanged");
  });

  it("only adds the line when no policy row is left and the line is missing", () => {
    const aangiftesOnly = PRODUCTION_BODY.slice(0, 2);
    const plan = planned(aangiftesOnly);
    expect(plan.body.map((b) => b._key)).toEqual([
      "reglementen-link",
      "k137",
      "k139",
    ]);
  });

  it("handles an empty body", () => {
    expect(planned([]).body.map((b) => b._key)).toEqual(["reglementen-link"]);
    expect(
      planDownloads({ _id: "page-downloads", _rev: "r1" }, POLICY_ASSETS)
        .action,
    ).toBe("update");
  });

  it("never adds a second line: a re-run recognises the line by any spelling of the link", () => {
    const line = (key: string, href: string): BodyItem => ({
      _key: key,
      _type: "block",
      style: "normal",
      markDefs: [{ _key: "m", _type: "link", href }],
      children: [
        { _key: "s", _type: "span", marks: ["m"], text: "Reglementen" },
      ],
    });
    for (const href of [
      "/club/reglementen",
      "/club/reglementen/",
      "https://www.kcvvelewijt.be/club/reglementen",
      "https://kcvvelewijt.be/club/reglementen/",
    ]) {
      const body = [line("by-hand", href), ...PRODUCTION_BODY.slice(0, 2)];
      expect(planDownloads(downloads(body), POLICY_ASSETS).action).toBe(
        "unchanged",
      );
    }
    // policy rows still go, and no second line (or duplicate key) appears
    const plan = planned([
      line("by-hand", "https://www.kcvvelewijt.be/club/reglementen/"),
      ...PRODUCTION_BODY,
    ]);
    expect(plan.body.map((b) => b._key)).toEqual(["by-hand", "k137", "k139"]);
    expect(plan.removed).toBe(10);
  });
});

describe("stepRefusal", () => {
  it("refuses --step all on production, and only there", () => {
    expect(stepRefusal("all", "production")).toMatch(/staging/);
    expect(stepRefusal("all", "staging")).toBeNull();
    expect(stepRefusal("page", "production")).toBeNull();
    expect(stepRefusal("downloads", "production")).toBeNull();
  });
});

describe("planDownloads: the line and its key", () => {
  const AANGIFTEN = PRODUCTION_BODY.slice(0, 2);
  const textBlock = (key: string, style: string, href?: string): BodyItem => ({
    _key: key,
    _type: "block",
    style,
    markDefs: href ? [{ _key: "m", _type: "link", href }] : [],
    children: [
      { _key: "s", _type: "span", marks: href ? ["m"] : [], text: "Tekst" },
    ],
  });

  it("replaces a block that only holds the key of the line, never two blocks with one key", () => {
    for (const stale of [
      textBlock("reglementen-link", "normal"), // no link
      textBlock("reglementen-link", "normal", "/ergens-anders"), // another link
      textBlock("reglementen-link", "h2", "/club/reglementen"), // not a paragraph
    ]) {
      const plan = planned([stale, ...AANGIFTEN]);
      const keys = plan.body.map((b) => b._key);
      expect(keys).toEqual(["reglementen-link", "k137", "k139"]);
      expect(plan.body[0]!.markDefs).toEqual([
        {
          _key: "reglementen-link-l1",
          _type: "link",
          href: "/club/reglementen",
        },
      ]);
    }
  });

  it("keeps a genuine line that holds the key", () => {
    const genuine = textBlock(
      "reglementen-link",
      "normal",
      "/club/reglementen",
    );
    expect(
      planDownloads(downloads([genuine, ...AANGIFTEN]), POLICY_ASSETS).action,
    ).toBe("unchanged");
  });

  it("accepts a query or an anchor on the link", () => {
    for (const href of [
      "/club/reglementen?x=1",
      "/club/reglementen#top",
      "/club/reglementen/?a#b",
    ]) {
      expect(
        planDownloads(
          downloads([textBlock("hand", "normal", href), ...AANGIFTEN]),
          POLICY_ASSETS,
        ).action,
      ).toBe("unchanged");
    }
  });

  it("does not take another page for the line", () => {
    expect(
      planned([
        textBlock("hand", "normal", "/club/reglementen-oud"),
        ...AANGIFTEN,
      ]).body[0]!._key,
    ).toBe("reglementen-link");
  });
});
