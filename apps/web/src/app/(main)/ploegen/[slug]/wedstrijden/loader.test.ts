/**
 * `/ploegen/[slug]/wedstrijden` loader over `BffService.layerTest` — pins that
 * a failed **matches** read never turns into a 404 for a team whose own lookup
 * succeeded (#3041).
 *
 * The route used to carry `Effect.catchTag("HttpNotFound", () =>
 * Effect.sync(() => notFound()))` on this read. #3041 removed it. Three facts
 * decided it:
 *
 * - `getMatches` is a **list** read. PSD answers an unknown team id with
 *   `200 []`, which decodes cleanly; only `/games/{id}/info` opts into
 *   `emptyBodyIsNotFound` (#2911). So `HttpNotFound` here can never carry the
 *   "stale `psdId` in Sanity" meaning `classify-bff-failure.ts` documents.
 * - The only remaining producer is PSD 404-ing the endpoint itself — an
 *   outage. Degrading that to `[]` would render "Nog geen wedstrijden
 *   gepland" for a team with a full fixture list.
 * - A 404 for a team whose lookup just succeeded is the strictly worse
 *   outcome.
 *
 * So every failure of the read, permanent or transient, fails the loader as
 * itself: the page's `Effect.orDie` sends it to the error boundary.
 *
 * The season-gap producer of `HttpNotFound` on this read is answered as `[]` in
 * the BFF instead (`apps/api/src/psd/service.ts`, covered by
 * `apps/api/src/psd/service.test.ts`), so it never reaches this route as an
 * error at all.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HttpNotFound } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { createRawMatch } from "@/lib/utils/match.fixtures";
import { teamVM } from "../team.fixtures";
import { loadTeamMatchesPage } from "./loader";

type Bff = Parameters<typeof BffService.layerTest>[0];

const load = (bff: Bff, psdId: string | null = "9401") =>
  loadTeamMatchesPage(teamVM({ psdId })).pipe(
    Effect.provide(BffService.layerTest(bff)),
  );

describe("loadTeamMatchesPage", () => {
  it.effect("reads the matches of the team's PSD id as schedule rows", () =>
    Effect.gen(function* () {
      const getMatches = vi.fn(() =>
        Effect.succeed([createRawMatch({ id: 7 })]),
      );

      const data = yield* load({ getMatches });

      expect(getMatches).toHaveBeenCalledWith(9401);
      expect(data.psdTeamId).toBe(9401);
      expect(data.matches.map((m) => m.id)).toEqual([7]);
    }),
  );

  it.effect("reads the clock of the render, so a test can pin it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-07-01T12:00:00Z"));

      const data = yield* load({ getMatches: () => Effect.succeed([]) });

      expect(data.now.toISOString()).toBe("2026-07-01T12:00:00.000Z");
    }),
  );

  it.effect(
    "fails a permanent matches failure as itself, never as a not-found (#3041)",
    () =>
      Effect.gen(function* () {
        const notFound = yield* Effect.flip(
          load({
            getMatches: () =>
              Effect.fail(
                new HttpNotFound({ error: "psd 404'd the endpoint" }),
              ),
          }),
        );
        const decodeFailure = new BffError({ reason: "permanent" });
        const decode = yield* Effect.flip(
          load({ getMatches: () => Effect.fail(decodeFailure) }),
        );

        // Each rejects with its own failure: no tag on this read gets its own
        // path, and the shared path is the error boundary.
        expect(notFound).toBeInstanceOf(HttpNotFound);
        expect(decode).toBe(decodeFailure);
      }),
  );

  it.effect("fails a transient matches failure too", () =>
    Effect.gen(function* () {
      const failure = new BffError({ reason: "transient" });
      const error = yield* Effect.flip(
        load({ getMatches: () => Effect.fail(failure) }),
      );
      expect(error).toBe(failure);
    }),
  );

  // `parseInt` read "01" as 1 and "12abc" as 12 — a different team's matches (#3642).
  it.effect.each(["01", "12abc", null])(
    "treats psdId %j as no PSD id: no matches read",
    (psdId) =>
      Effect.gen(function* () {
        const getMatches = vi.fn(() => Effect.succeed([createRawMatch()]));

        const data = yield* load({ getMatches }, psdId);

        expect(getMatches).not.toHaveBeenCalled();
        expect(data.psdTeamId).toBeNull();
        expect(data.matches).toEqual([]);
      }),
  );
});
