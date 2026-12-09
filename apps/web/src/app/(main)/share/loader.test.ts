/**
 * The `/share` loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#3995, ADR 0003): the rows are typed by Sanity
 * typegen, the real mappers run, and a failed BFF read is a real `BffError`.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import { SHARE_ARTICLES_QUERY } from "@/lib/repositories/article.repository";
import { SHARE_EVENTS_QUERY } from "@/lib/repositories/event.repository";
import { PLAYERS_QUERY } from "@/lib/repositories/player.repository";
import { MATCHBALS_QUERY } from "@/lib/repositories/sponsor.repository";
import { SanityService } from "@/lib/sanity/sanity-service";
import type {
  MATCHBALS_QUERY_RESULT,
  SHARE_EVENTS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import type { Match } from "@/lib/effect/match.schema";
import { loadSharePage } from "./loader";

type SanityRows = Parameters<typeof SanityService.layerTest>[0];

const match = (id: number): Match => ({
  id,
  date: new Date("2026-12-12T15:00:00"),
  time: "15:00",
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: 2, name: "KFC Turnhout" },
  status: "scheduled",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
});

const eventRow = (
  over: Partial<SHARE_EVENTS_QUERY_RESULT["list"][number]>,
): SHARE_EVENTS_QUERY_RESULT["list"][number] => ({
  slug: "mosselfestijn",
  title: "Mosselfestijn",
  eventType: "Clubevent",
  dateStart: "2026-12-12T17:00:00Z",
  dateEnd: null,
  location: "Sporthal",
  coverUrl: null,
  hotspot: null,
  crop: null,
  dimensions: null,
  ...over,
});

const matchbals: MATCHBALS_QUERY_RESULT = [
  {
    matchId: "3602",
    sponsor: { id: "s1", name: "Alupoort", url: null, logoUrl: null },
  },
];

const sanityRows = (over: Record<string, unknown> = {}) => ({
  [PLAYERS_QUERY]: [],
  [MATCHBALS_QUERY]: matchbals,
  [SHARE_ARTICLES_QUERY]: { list: [], picked: null },
  [SHARE_EVENTS_QUERY]: { list: [eventRow({})], picked: null },
  ...over,
});

const load = (
  rows: SanityRows = sanityRows(),
  getMatchesWindow: BffServiceInterface["getMatchesWindow"] = () =>
    Effect.succeed([match(3602)]),
  slugs: [string | undefined, string | undefined] = [undefined, undefined],
) =>
  loadSharePage(...slugs).pipe(
    Effect.provide(SanityService.layerTest(rows)),
    Effect.provide(BffService.layerTest({ getMatchesWindow })),
  );

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadSharePage", () => {
  it.effect("offers each match of the window with its matchday sponsor", () =>
    Effect.gen(function* () {
      const data = yield* load();
      expect(data.matches).toHaveLength(1);
      expect(data.matches[0]).toMatchObject({
        id: 3602,
        label: "KCVV Elewijt - KFC Turnhout",
        dateTime: "Zaterdag · 15:00",
        matchbal: { name: "Alupoort" },
      });
      expect(data.pageKey).toBe("share");
      expect(data.initial).toBeUndefined();
    }),
  );

  it.effect("reads no match as an empty picker on a 404, not a failure", () =>
    Effect.gen(function* () {
      const data = yield* load(sanityRows(), () =>
        Effect.fail(new HttpNotFound({ error: "no window" })),
      );
      expect(data.matches).toEqual([]);
    }),
  );

  it.effect(
    "fails the page on a BFF failure, never an empty picker (#2782)",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          load(sanityRows(), () =>
            Effect.fail(new BffError({ reason: "permanent" })),
          ),
        );
        expect(Exit.isFailure(exit)).toBe(true);
      }),
  );

  it.effect(
    "shares without the sponsor plate when the matchbal read fails",
    () =>
      Effect.gen(function* () {
        const rows: Record<string, unknown> = sanityRows();
        delete rows[MATCHBALS_QUERY];
        const data = yield* load(rows);
        expect(data.matches[0]?.matchbal).toBeUndefined();
      }),
  );

  it.effect("empties a picker whose read failed and keeps the other", () =>
    Effect.gen(function* () {
      const rows: Record<string, unknown> = sanityRows();
      delete rows[SHARE_ARTICLES_QUERY];
      const data = yield* load(rows);
      expect(data.articles).toEqual([]);
      expect(data.events.map((e) => e.slug)).toEqual(["mosselfestijn"]);
    }),
  );

  it.effect("opens a deep-linked event, and keys the tool by it", () =>
    Effect.gen(function* () {
      const picked = eventRow({ slug: "mosselfestijn" });
      const data = yield* load(
        sanityRows({ [SHARE_EVENTS_QUERY]: { list: [], picked } }),
        undefined,
        [undefined, "mosselfestijn"],
      );
      expect(data.pageKey).toBe("e:mosselfestijn");
      expect(data.initial).toMatchObject({
        kind: "event",
        item: { slug: "mosselfestijn", title: "Mosselfestijn" },
      });
    }),
  );

  it.effect("leaves a local-midnight event start without an hour", () =>
    Effect.gen(function* () {
      const data = yield* load(
        sanityRows({
          [SHARE_EVENTS_QUERY]: {
            list: [eventRow({ dateStart: "2026-12-11T23:00:00Z" })],
            picked: null,
          },
        }),
      );
      expect(data.events[0]?.time).toBe("");
    }),
  );
});
