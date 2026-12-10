/**
 * The sponsors loader over `SanityService.layerTest` (#3981, ADR 0003): the
 * rows are typed by Sanity typegen and the real mapper runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SPONSORS_QUERY } from "@/lib/repositories/sponsor.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { SPONSORS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { loadSponsorsPage } from "./loader";

const row = (
  over: Partial<SPONSORS_QUERY_RESULT[number]>,
): SPONSORS_QUERY_RESULT[number] => ({
  id: "s",
  name: "S",
  url: null,
  type: null,
  tier: null,
  featured: false,
  description: null,
  logoUrl: null,
  ...over,
});

const load = (rows: SPONSORS_QUERY_RESULT) =>
  loadSponsorsPage().pipe(
    Effect.provide(SanityService.layerTest({ [SPONSORS_QUERY]: rows })),
  );

describe("loadSponsorsPage", () => {
  it.effect("orders the wall by tier, then by name", () =>
    Effect.gen(function* () {
      const { sponsors } = yield* load([
        row({ id: "c", name: "Zeta", tier: "sympathisant" }),
        row({ id: "b", name: "Beta", tier: "sponsor" }),
        row({ id: "a", name: "Alfa", tier: "sponsor" }),
        row({ id: "h", name: "Hoofd", tier: "hoofdsponsor" }),
      ]);
      expect(sponsors.map((s) => s.id)).toEqual(["h", "a", "b", "c"]);
    }),
  );

  it.effect(
    "maps a row to the wall's shape: a missing field is absent, a missing logo empty",
    () =>
      Effect.gen(function* () {
        const { sponsors } = yield* load([
          row({ id: "x", name: "X", featured: true }),
          row({
            id: "y",
            name: "Y",
            url: "https://y.example",
            tier: "sponsor",
            description: "Bakker",
            logoUrl: "https://cdn.sanity.io/y.webp",
          }),
        ]);
        expect(sponsors).toEqual([
          {
            id: "x",
            name: "X",
            logo: "",
            url: undefined,
            tier: undefined,
            featured: true,
            description: undefined,
          },
          {
            id: "y",
            name: "Y",
            logo: "https://cdn.sanity.io/y.webp",
            url: "https://y.example",
            tier: "sponsor",
            featured: false,
            description: "Bakker",
          },
        ]);
      }),
  );

  // The wall is the page's subject (#2563): the page turns this into a throw,
  // so under ISR the last good page is kept instead of an empty wall cached.
  it.effect(
    "leaves a failed read in the error channel, never an empty wall",
    () =>
      Effect.gen(function* () {
        const error = yield* loadSponsorsPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [SPONSORS_QUERY]: () =>
                Effect.fail(
                  new SanityReadError({
                    cause: new Error("Sanity is unreachable"),
                  }),
                ),
            }),
          ),
          Effect.flip,
        );

        expect(error._tag).toBe("SanityReadError");
      }),
  );
});
