/**
 * The sponsor queries over `SanityService.layerTest` (#3981): the rows are
 * typed by Sanity typegen, and a handler checks what a query sends.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  findMatchbals,
  findMatchbalSponsor,
  findSponsors,
  MATCHBAL_BY_MATCH_QUERY,
  MATCHBALS_QUERY,
  SPONSORS_QUERY,
} from "../sponsor.repository";
import {
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type {
  MATCHBAL_BY_MATCH_QUERY_RESULT,
  SPONSORS_QUERY_RESULT,
} from "../../sanity/sanity.types";

const sponsorRow: SPONSORS_QUERY_RESULT[number] = {
  id: "sponsor-1",
  name: "Acme Corp",
  url: "https://acme.example.com",
  type: "crossing",
  tier: "hoofdsponsor",
  featured: true,
  description: null,
  logoUrl: "https://cdn.sanity.io/logo.webp",
};

const matchbalSponsor: NonNullable<MATCHBAL_BY_MATCH_QUERY_RESULT> = {
  id: "sponsor-1",
  name: "Alupoort",
  url: "https://www.alupoort.be",
  logoUrl: "https://cdn.sanity.io/logo.webp",
};

const MATCHBAL_CACHE: GroqCacheOptions = {
  revalidate: 60 * 60 * 24,
  tags: ["matchbal", "sponsors"],
};

describe("findSponsors", () => {
  it.effect(
    "returns the rows as the query projects them, tagged sponsors",
    () =>
      Effect.gen(function* () {
        const sent: unknown[] = [];
        const sponsors = yield* findSponsors().pipe(
          Effect.provide(
            SanityService.layerTest({
              [SPONSORS_QUERY]: (params, cache) => {
                sent.push(params, cache);
                return Effect.succeed([sponsorRow]);
              },
            }),
          ),
        );

        expect(sponsors).toEqual([sponsorRow]);
        expect(sent).toEqual([
          {},
          { revalidate: 60 * 60 * 24, tags: ["sponsors"] },
        ]);
      }),
  );
});

describe("findMatchbalSponsor", () => {
  it.effect("asks for the Match by id, tagged matchbal and sponsors", () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      const sponsor = yield* findMatchbalSponsor("3414").pipe(
        Effect.provide(
          SanityService.layerTest({
            [MATCHBAL_BY_MATCH_QUERY]: (params, cache) => {
              sent.push(params, cache);
              return Effect.succeed(matchbalSponsor);
            },
          }),
        ),
      );

      expect(sponsor).toEqual(matchbalSponsor);
      expect(sent).toEqual([{ matchId: "3414" }, MATCHBAL_CACHE]);
    }),
  );

  it.effect("returns null for a Match without a Matchbal", () =>
    Effect.gen(function* () {
      const sponsor = yield* findMatchbalSponsor("3415").pipe(
        Effect.provide(
          SanityService.layerTest({ [MATCHBAL_BY_MATCH_QUERY]: null }),
        ),
      );
      expect(sponsor).toBeNull();
    }),
  );
});

describe("findMatchbals", () => {
  it.effect(
    "lists every Matchbal with its Sponsor, tagged matchbal and sponsors",
    () =>
      Effect.gen(function* () {
        const sent: unknown[] = [];
        const rows = [{ matchId: "3414", sponsor: matchbalSponsor }];
        const matchbals = yield* findMatchbals().pipe(
          Effect.provide(
            SanityService.layerTest({
              [MATCHBALS_QUERY]: (params, cache) => {
                sent.push(params, cache);
                return Effect.succeed(rows);
              },
            }),
          ),
        );

        expect(matchbals).toEqual(rows);
        expect(sent).toEqual([{}, MATCHBAL_CACHE]);
      }),
  );

  it.effect("drops a Matchbal whose Sponsor reference dangles", () =>
    Effect.gen(function* () {
      const matchbals = yield* findMatchbals().pipe(
        Effect.provide(
          SanityService.layerTest({
            [MATCHBALS_QUERY]: [{ matchId: "1", sponsor: null }],
          }),
        ),
      );
      expect(matchbals).toEqual([]);
    }),
  );
});
