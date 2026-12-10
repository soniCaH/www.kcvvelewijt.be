/**
 * A club CMS page's loader over `SanityService.layerTest` (#3994, ADR 0003):
 * the row is typed by Sanity typegen and the real mapping runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PAGE_BY_SLUG_QUERY } from "@/lib/repositories/page.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { PAGE_BY_SLUG_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { clubPageMetadata, loadClubPage } from "./loader";

type PageRow = NonNullable<PAGE_BY_SLUG_QUERY_RESULT>;

const block = (text: string): NonNullable<PageRow["body"]>[number] => ({
  _type: "block",
  _key: `k-${text}`,
  children: [{ _type: "span", _key: `s-${text}`, text, marks: [] }],
  style: "normal",
  markDefs: [],
  fileUrl: null,
  fileSize: null,
  fileMimeType: null,
  fileOriginalFilename: null,
  asset: null,
});

const row = (over: Partial<PageRow> = {}): PageRow => ({
  id: "page-1",
  title: "Downloads",
  slug: "downloads",
  heroImageUrl: null,
  metaDescription: null,
  ogImageUrl: null,
  closingCta: null,
  body: [block("Page content")],
  ...over,
});

const closingCta = {
  heading: "Staat je vraag er niet bij?",
  emphasis: "er niet bij",
  lead: "Op de hulppagina vind je altijd de juiste persoon.",
  buttonLabel: "Naar de hulppagina",
  href: "/hulp",
};

const load = (slug: string, answer: PAGE_BY_SLUG_QUERY_RESULT) =>
  loadClubPage(slug).pipe(
    Effect.provide(SanityService.layerTest({ [PAGE_BY_SLUG_QUERY]: answer })),
  );

describe("loadClubPage", () => {
  it.effect("reads the page stored under the route's slug", () =>
    Effect.gen(function* () {
      const sent: Record<string, unknown>[] = [];
      yield* loadClubPage("cashless/voorwaarden").pipe(
        Effect.provide(
          SanityService.layerTest({
            [PAGE_BY_SLUG_QUERY]: (params) => {
              sent.push(params);
              return Effect.succeed(null);
            },
          }),
        ),
      );
      expect(sent).toEqual([{ slug: "cashless/voorwaarden" }]);
    }),
  );

  it.effect("is null for a slug no page document carries", () =>
    Effect.gen(function* () {
      expect(yield* load("nergens", null)).toBeNull();
    }),
  );

  it.effect(
    "leaves a failed read in the error channel, for the caller to decide",
    () =>
      Effect.gen(function* () {
        const error = yield* loadClubPage("downloads").pipe(
          Effect.provide(
            SanityService.layerTest({
              [PAGE_BY_SLUG_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: "down" })),
            }),
          ),
          Effect.flip,
        );
        expect(error._tag).toBe("SanityReadError");
      }),
  );

  it.effect("keeps the page and the route's own slug", () =>
    Effect.gen(function* () {
      const data = yield* load("downloads", row());
      expect(data?.slug).toBe("downloads");
      expect(data?.page.title).toBe("Downloads");
      expect(data?.body).toHaveLength(1);
    }),
  );

  it.effect("has an empty body for a page with none", () =>
    Effect.gen(function* () {
      const data = yield* load("downloads", row({ body: null }));
      expect(data?.body).toEqual([]);
    }),
  );

  describe("a document index (#3911)", () => {
    it.effect("is a page with a card group", () =>
      Effect.gen(function* () {
        const documentGroup: NonNullable<PageRow["body"]>[number] = {
          _type: "documentGroup",
          _key: "g1",
          title: "Samen veilig en respectvol",
          documents: [],
          fileUrl: null,
          fileSize: null,
          fileMimeType: null,
          fileOriginalFilename: null,
          asset: null,
        };
        const data = yield* load(
          "reglementen",
          row({ body: [block("Intro"), documentGroup] }),
        );
        expect(data?.isDocumentIndex).toBe(true);
      }),
    );

    it.effect("is a page with a file row", () =>
      Effect.gen(function* () {
        const fileRow: NonNullable<PageRow["body"]>[number] = {
          _type: "fileAttachment",
          _key: "f1",
          label: "Ongevalsaangifte",
          fileUrl: "https://cdn.sanity.io/files/a/b/aangifte.pdf",
          fileSize: 1000,
          fileMimeType: "application/pdf",
          fileOriginalFilename: "aangifte.pdf",
          asset: null,
        };
        const data = yield* load("downloads", row({ body: [fileRow] }));
        expect(data?.isDocumentIndex).toBe(true);
      }),
    );

    it.effect("is not an ordinary page", () =>
      Effect.gen(function* () {
        expect((yield* load("downloads", row()))?.isDocumentIndex).toBe(false);
      }),
    );
  });

  describe("the closing band (#3911)", () => {
    it.effect(
      "trims the emphasis, which the Studio trims before it validates",
      () =>
        Effect.gen(function* () {
          const data = yield* load(
            "downloads",
            row({ closingCta: { ...closingCta, emphasis: "  er niet bij " } }),
          );
          expect(data?.closingCta?.emphasis).toBe("er niet bij");
        }),
    );

    it.effect("drops a blank emphasis", () =>
      Effect.gen(function* () {
        const data = yield* load(
          "downloads",
          row({ closingCta: { ...closingCta, emphasis: "  " } }),
        );
        expect(data?.closingCta?.emphasis).toBeUndefined();
      }),
    );

    it.effect("is complete or absent: a half-filled object gives none", () =>
      Effect.gen(function* () {
        const data = yield* load(
          "downloads",
          row({
            closingCta: {
              heading: "Alleen een kop",
              emphasis: null,
              lead: null,
              buttonLabel: null,
              href: null,
            },
          }),
        );
        expect(data?.closingCta).toBeNull();
      }),
    );
  });

  describe("the membership band", () => {
    it.effect("closes the praktische-informatie page", () =>
      Effect.gen(function* () {
        const data = yield* load(
          "praktische-informatie",
          row({ slug: "praktische-informatie" }),
        );
        expect(data?.showMembershipBand).toBe(true);
      }),
    );

    it.effect("closes no other page", () =>
      Effect.gen(function* () {
        expect((yield* load("downloads", row()))?.showMembershipBand).toBe(
          false,
        );
      }),
    );

    it.effect("gives way to the page's own closing band", () =>
      Effect.gen(function* () {
        const data = yield* load(
          "praktische-informatie",
          row({ slug: "praktische-informatie", closingCta }),
        );
        expect(data?.closingCta).not.toBeNull();
        expect(data?.showMembershipBand).toBe(false);
      }),
    );
  });
});

describe("clubPageMetadata", () => {
  it.effect(
    "points the canonical at the route's full path, a two-segment one too",
    () =>
      Effect.gen(function* () {
        const data = yield* load(
          "cashless/voorwaarden",
          row({ title: "Algemene voorwaarden: Cashless Clubkaart" }),
        );

        expect(clubPageMetadata("cashless/voorwaarden", data)).toMatchObject({
          title: "Algemene voorwaarden: Cashless Clubkaart",
          alternates: {
            canonical: expect.stringContaining("/club/cashless/voorwaarden"),
          },
        });
      }),
  );

  it("keeps a slug no page carries out of the index", () => {
    expect(clubPageMetadata("nergens", null)).toEqual({
      title: "Pagina niet gevonden",
      robots: { index: false, follow: false },
    });
  });
});
