/**
 * The sponsor wall's loader over `SanityService.layerTest` (#3994, ADR 0003):
 * the rows are typed by Sanity typegen and the real filter runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SPONSORS_QUERY } from "@/lib/repositories/sponsor.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { SPONSORS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { loadSponsorWall } from "../sponsor-wall";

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

const load = (answer: Parameters<typeof SanityService.layerTest>[0]) =>
  loadSponsorWall().pipe(Effect.provide(SanityService.layerTest(answer)));

describe("loadSponsorWall", () => {
  it.effect("keeps the hoofd and sponsor tiers, in the wall's shape", () =>
    Effect.gen(function* () {
      const sponsors = yield* load({
        [SPONSORS_QUERY]: [
          row({
            id: "h",
            name: "Hoofd",
            tier: "hoofdsponsor",
            url: "https://h.example",
            logoUrl: "https://cdn.sanity.io/h.webp",
          }),
          row({ id: "x", name: "Sympathisant", tier: "sympathisant" }),
          row({ id: "s", name: "Sponsor", tier: "sponsor" }),
        ],
      });

      expect(sponsors).toEqual([
        {
          id: "h",
          name: "Hoofd",
          logo: "https://cdn.sanity.io/h.webp",
          url: "https://h.example",
          tier: "hoofdsponsor",
        },
        { id: "s", name: "Sponsor", logo: "", url: undefined, tier: "sponsor" },
      ]);
    }),
  );

  it.effect(
    "keeps an untiered Sponsor of a crossing, green or white type, as a sponsor",
    () =>
      Effect.gen(function* () {
        const sponsors = yield* load({
          [SPONSORS_QUERY]: [
            row({ id: "a", type: "crossing" }),
            row({ id: "b", type: "green" }),
            row({ id: "c", type: "white" }),
            row({ id: "d", type: null }),
          ],
        });

        expect(sponsors.map((s) => [s.id, s.tier])).toEqual([
          ["a", "sponsor"],
          ["b", "sponsor"],
          ["c", "sponsor"],
        ]);
      }),
  );

  it.effect("degrades to an empty wall when the read fails", () =>
    Effect.gen(function* () {
      const sponsors = yield* load({
        [SPONSORS_QUERY]: () =>
          Effect.fail(new SanityReadError({ cause: "down" })),
      });

      expect(sponsors).toEqual([]);
    }),
  );

  it.effect("degrades to an empty wall when the read dies", () =>
    Effect.gen(function* () {
      const sponsors = yield* load({
        [SPONSORS_QUERY]: () => Effect.die(new Error("Sanity is unreachable")),
      });

      expect(sponsors).toEqual([]);
    }),
  );
});
