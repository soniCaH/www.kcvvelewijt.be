/**
 * The search loader over `SanityService.layerTest` (#4126, ADR 0003): the rows
 * are typed by Sanity typegen, the repositories and the matching run for real.
 * The route's HTTP shape is `route.test.ts`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Latch, Ref } from "effect";
import { vi } from "vitest";
import { ARTICLES_QUERY } from "@/lib/repositories/article.repository";
import {
  findPlayers,
  PLAYERS_QUERY,
} from "@/lib/repositories/player.repository";
import { ORGANIGRAM_NODES_QUERY } from "@/lib/repositories/staff.repository";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  ARTICLES_QUERY_RESULT,
  ORGANIGRAM_NODES_QUERY_RESULT,
  PLAYERS_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import {
  loadSearchResults,
  parseSearchRequest,
  rankResults,
  searchCacheControl,
  searchFailureResponse,
  type SearchType,
} from "./loader";

type Rows = Parameters<typeof SanityService.layerTest>[0];

const article = (
  id: string,
  title: string,
  tags: string[] = [],
): ARTICLES_QUERY_RESULT[number] =>
  ({
    id,
    title,
    slug: `slug-${id}`,
    tags,
    publishedAt: null,
    coverImageUrl: null,
  }) as ARTICLES_QUERY_RESULT[number];

const player = (
  id: string,
  firstName: string,
  lastName: string,
  psdId: string | null,
): PLAYERS_QUERY_RESULT[number] =>
  ({
    _id: id,
    firstName,
    lastName,
    psdId,
  }) as PLAYERS_QUERY_RESULT[number];

const team = (
  id: string,
  name: string,
  displayName: string,
  slug: string,
): TEAMS_QUERY_RESULT[number] =>
  ({ _id: id, name, displayName, slug }) as TEAMS_QUERY_RESULT[number];

type NodeMember = NonNullable<
  ORGANIGRAM_NODES_QUERY_RESULT[number]["members"]
>[number];

const member = (
  id: string,
  name: string,
  psdId: string | null,
  photoUrl: string | null = null,
): NodeMember => ({
  id,
  name,
  photoUrl,
  psdImageUrl: null,
  email: null,
  phone: null,
  psdId,
});

const node = (
  id: string,
  roleCode: string | null,
  members: NodeMember[],
): ORGANIGRAM_NODES_QUERY_RESULT[number] => ({
  _id: id,
  title: `Node ${id}`,
  roleCode,
  department: "hoofdbestuur",
  pillar: null,
  parentId: null,
  description: null,
  members,
});

/** Every query answers empty unless the test sets rows for it. */
const search = (
  query: string,
  type: SearchType | undefined,
  rows: {
    articles?: ARTICLES_QUERY_RESULT;
    players?: PLAYERS_QUERY_RESULT;
    nodes?: ORGANIGRAM_NODES_QUERY_RESULT;
    teams?: TEAMS_QUERY_RESULT;
  } = {},
  overrides: Rows = {},
) =>
  loadSearchResults(query, type, findPlayers().pipe(Effect.orDie)).pipe(
    Effect.provide(
      SanityService.layerTest({
        [ARTICLES_QUERY]: rows.articles ?? [],
        [PLAYERS_QUERY]: rows.players ?? [],
        [ORGANIGRAM_NODES_QUERY]: rows.nodes ?? [],
        [TEAMS_QUERY]: rows.teams ?? [],
        ...overrides,
      }),
    ),
  );

describe("parseSearchRequest", () => {
  const parse = (query: string) =>
    parseSearchRequest(new URLSearchParams(query));

  it.each([
    ["", /required/i],
    ["q=", /required/i],
    ["q=%20%20%20", /required/i],
    ["q=a", /at least 2 characters/i],
  ])("is a 400 for %j: %s", (query, message) => {
    expect(parse(query)).toEqual({ error: expect.stringMatching(message) });
  });

  it.each(["invalid", "foo", "123"])(
    "is a 400 for an unrecognised type '%s'",
    (type) => {
      expect(parse(`q=test&type=${type}`)).toEqual({
        error: expect.stringMatching(/invalid type/i),
      });
    },
  );

  it("validates the query before the type (empty query + invalid type)", () => {
    expect(parse("q=&type=invalid")).toEqual({
      error: expect.stringMatching(/required/i),
    });
  });

  it("validates the query length before the type (1 char + invalid type)", () => {
    expect(parse("q=a&type=invalid")).toEqual({
      error: expect.stringMatching(/at least 2 characters/i),
    });
  });

  it("validates the type when the query is valid", () => {
    expect(parse("q=test&type=badtype")).toEqual({
      error: expect.stringMatching(/invalid type/i),
    });
  });

  it("trims the query and has no type filter without one", () => {
    expect(parse("q=%20%20test%20%20")).toEqual({
      query: "test",
      type: undefined,
    });
  });

  it.each(["article", "player", "staff", "team", "ARTICLE", " Team "])(
    "accepts type=%j, case-insensitively",
    (type) => {
      expect(parse(`q=test&type=${encodeURIComponent(type)}`)).toEqual({
        query: "test",
        type: type.trim().toLowerCase(),
      });
    },
  );
});

describe("searchCacheControl", () => {
  it("is publicly cacheable outside preview mode", () => {
    expect(searchCacheControl(false)).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
  });

  it("is private and uncached in preview mode, which reads unpublished changes (#3619)", () => {
    expect(searchCacheControl(true)).toBe("private, no-store");
  });
});

describe("loadSearchResults", () => {
  it.effect.each(["article", "player", "staff", "team", undefined] as const)(
    "has no results for type=%s when nothing matches",
    (type) =>
      Effect.gen(function* () {
        expect(yield* search("test", type)).toEqual([]);
      }),
  );

  it.effect(
    "leaves a failed read in the error channel (the route answers 500)",
    () =>
      Effect.gen(function* () {
        const error = yield* search(
          "test",
          undefined,
          {},
          {
            [ARTICLES_QUERY]: () =>
              Effect.fail(new SanityReadError({ cause: new Error("boom") })),
          },
        ).pipe(Effect.flip);

        expect(error).toBeInstanceOf(SanityReadError);
      }),
  );

  it.effect(
    "a failed read, dying as the route's orDie makes it, becomes a generic 500",
    () =>
      Effect.gen(function* () {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const rejection = yield* Effect.promise(() =>
          Effect.runPromise(
            search(
              "test",
              undefined,
              {},
              {
                [ARTICLES_QUERY]: () =>
                  Effect.fail(
                    new SanityReadError({ cause: new Error("boom") }),
                  ),
              },
            ).pipe(Effect.orDie),
          ).then(
            () => undefined,
            (reason: unknown) => reason,
          ),
        );

        const response = searchFailureResponse(rejection);

        expect(response.status).toBe(500);
        expect(yield* Effect.promise(() => response.json())).toEqual({
          error: "Internal server error",
        });
        expect(error).toHaveBeenCalledWith(
          "[Search API] Error:",
          expect.anything(),
        );
        error.mockRestore();
      }),
  );

  // The reads wait for each other: the search only completes when all of them
  // have started, so it fails (times out) when they run in sequence (#4130).
  it.live(
    "runs the reads of every type at the same time, and lists them in type order",
    () =>
      Effect.gen(function* () {
        const started = yield* Ref.make(0);
        const allStarted = yield* Latch.make();
        // `finishAfter` holds a read back once all four have started, so the
        // reads finish in a different order than the types are listed in.
        const meet =
          <A>(rows: A, finishAfter: Duration.Input = 0) =>
          () =>
            Ref.updateAndGet(started, (n) => n + 1).pipe(
              Effect.flatMap((n) => (n === 4 ? allStarted.open : Effect.void)),
              Effect.andThen(allStarted.await),
              Effect.andThen(Effect.sleep(finishAfter)),
              Effect.as(rows),
            );

        const results = yield* search(
          "mix",
          undefined,
          {},
          {
            [ARTICLES_QUERY]: meet([article("a", "Mix")], "50 millis"),
            [PLAYERS_QUERY]: meet([player("p", "Mix", "", "1")]),
            [ORGANIGRAM_NODES_QUERY]: meet([
              node("n", null, [member("s", "Mix", "2")]),
            ]),
            [TEAMS_QUERY]: meet([team("t", "Mix", "Mix", "mix")]),
          },
        ).pipe(Effect.timeout("500 millis"));

        // Equal titles keep the order they were combined in, before ranking:
        // by type, not by which read finished first (the article read is last).
        expect(results.map((r) => r.type)).toEqual([
          "article",
          "player",
          "staff",
          "team",
        ]);
      }),
  );

  describe("staff", () => {
    it.effect(
      "matches on the member's name, by role, and links /staf/<psdId>",
      () =>
        Effect.gen(function* () {
          const results = yield* search("jan", "staff", {
            nodes: [
              node("node-1", "PRES", [
                member(
                  "staff-1",
                  "Jan Janssens",
                  "123",
                  "https://cdn.sanity.io/jan.webp",
                ),
              ]),
              node("node-2", "SEC", [member("staff-2", "Piet Pieters", "456")]),
            ],
          });

          expect(results).toEqual([
            expect.objectContaining({
              type: "staff",
              title: "Jan Janssens",
              description: "PRES",
              url: "/staf/123",
              imageUrl: "https://cdn.sanity.io/jan.webp",
            }),
          ]);
        }),
    );

    it.effect("excludes staff members without href (no psdId)", () =>
      Effect.gen(function* () {
        expect(
          yield* search("karel", "staff", {
            nodes: [
              node("node-1", null, [member("staff-3", "KarelAnsen", null)]),
            ],
          }),
        ).toEqual([]);
      }),
    );

    it.effect("excludes staff members without a name", () =>
      Effect.gen(function* () {
        expect(
          yield* search("vacant", "staff", {
            nodes: [node("node-1", "TREAS", [member("staff-4", "  ", "789")])],
          }),
        ).toEqual([]);
      }),
    );

    // Regression for #2140: a member referenced by N organigramNodes produced N
    // near-identical /staf/{psdId} rows (one per role). The third node repeats
    // "PRES" to assert duplicate roleCodes are dropped.
    it.effect(
      "dedupes a member in several org-nodes into one result with the roles combined",
      () =>
        Effect.gen(function* () {
          const jan = member(
            "staff-1",
            "Jan Janssens",
            "123",
            "https://cdn.sanity.io/jan.webp",
          );

          const results = yield* search("jan", "staff", {
            nodes: [
              node("node-1", "PRES", [jan]),
              node("node-2", "SEC", [jan]),
              node("node-3", "PRES", [jan]),
            ],
          });

          expect(results).toEqual([
            expect.objectContaining({
              id: "staff-1",
              type: "staff",
              title: "Jan Janssens",
              description: "PRES · SEC",
              url: "/staf/123",
              imageUrl: "https://cdn.sanity.io/jan.webp",
            }),
          ]);
        }),
    );
  });

  describe("articles", () => {
    it.effect(
      "matches on title, case-insensitively, and links to /nieuws/<slug>",
      () =>
        Effect.gen(function* () {
          const results = yield* search("MECHELEN", "article", {
            articles: [
              article("1", "Winst tegen Mechelen"),
              article("2", "Training verplaatst"),
            ],
          });

          expect(results).toEqual([
            expect.objectContaining({
              type: "article",
              title: "Winst tegen Mechelen",
              url: "/nieuws/slug-1",
            }),
          ]);
        }),
    );

    it.effect("matches on a tag even when the title does not match", () =>
      Effect.gen(function* () {
        const results = yield* search("jeugd", "article", {
          articles: [
            article("1", "Wedstrijdverslag", ["Jeugd", "U15"]),
            article("2", "Training verplaatst", ["senioren"]),
          ],
        });

        expect(results.map((r) => r.title)).toEqual(["Wedstrijdverslag"]);
      }),
    );
  });

  describe("players", () => {
    it.effect("matches on the full name and links by psdId", () =>
      Effect.gen(function* () {
        // "c pe" only exists across the first/last name boundary.
        const results = yield* search("c pe", "player", {
          players: [
            player("p1", "Marc", "Peeters", "111"),
            player("p2", "Jan", "Janssens", "222"),
          ],
        });

        expect(results).toEqual([
          expect.objectContaining({
            type: "player",
            title: "Marc Peeters",
            url: "/spelers/111",
          }),
        ]);
      }),
    );

    it.effect(
      "drops players without an href (no psdId) even when the name matches",
      () =>
        Effect.gen(function* () {
          const results = yield* search("marc", "player", {
            players: [
              player("p1", "Marc", "Peeters", null),
              player("p2", "Marcel", "Dubois", "333"),
            ],
          });

          expect(results.map((r) => r.title)).toEqual(["Marcel Dubois"]);
        }),
    );
  });

  describe("teams", () => {
    const teams = [
      team("t1", "Eerste Elftallen A", "A-ploeg", "a-ploeg"),
      team("t2", "KCVVE U16", "U16", "u16"),
    ];

    it.effect("matches on displayName and titles the result with it", () =>
      Effect.gen(function* () {
        const results = yield* search("a-ploeg", "team", { teams });

        expect(results).toEqual([
          expect.objectContaining({
            type: "team",
            title: "A-ploeg",
            url: "/ploegen/a-ploeg",
          }),
        ]);
      }),
    );

    it.effect(
      "matches on the federation name but still titles the result with displayName",
      () =>
        Effect.gen(function* () {
          const results = yield* search("elftallen", "team", { teams });

          expect(results).toEqual([
            expect.objectContaining({
              title: "A-ploeg",
              url: "/ploegen/a-ploeg",
            }),
          ]);
        }),
    );
  });

  describe("ranking", () => {
    it.effect(
      "orders exact title, then prefix matches, then the rest, each alphabetically",
      () =>
        Effect.gen(function* () {
          // Deliberately scrambled so source order cannot explain the result.
          const results = yield* search("kcvv", "article", {
            articles: [
              article("1", "Zondag: KCVV wint"),
              article("2", "KCVV Zege"),
              article("3", "Alles over KCVV"),
              article("4", "KCVV"),
              article("5", "KCVV Beker"),
            ],
          });

          expect(results.map((r) => r.title)).toEqual([
            "KCVV", // exact
            "KCVV Beker", // prefix, alphabetical
            "KCVV Zege",
            "Alles over KCVV", // contains, alphabetical
            "Zondag: KCVV wint",
          ]);
        }),
    );

    it.effect("ranks across content types by title, not by type", () =>
      Effect.gen(function* () {
        const results = yield* search("u16", undefined, {
          articles: [article("1", "Over de U16")],
          teams: [team("t1", "KCVVE U16", "U16", "u16")],
        });

        expect(results.map((r) => r.title)).toEqual(["U16", "Over de U16"]);
      }),
    );

    it("does not reorder the list it is given", () => {
      const given = [
        { id: "1", type: "article", title: "b", url: "/b" },
        { id: "2", type: "article", title: "a", url: "/a" },
      ] as const;

      expect(rankResults(given, "x").map((r) => r.title)).toEqual(["a", "b"]);
      expect(given.map((r) => r.title)).toEqual(["b", "a"]);
    });
  });
});

describe("searchFailureResponse", () => {
  it("leaves Next's own control-flow signal untouched: it is no search failure", () => {
    const signal = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });

    expect(() => searchFailureResponse(signal)).toThrow(signal);
  });
});
