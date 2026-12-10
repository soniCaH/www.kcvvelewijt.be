/**
 * The worker's app layer with fake services behind the real router and the
 * real handlers: the fakes return plain objects, as the PSD transforms and the
 * handlers do, and the KV is a real `KvCacheService.layer` over an empty in-memory KV.
 */
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { PsdApi } from "@kcvv/api-contract";
import { makeTestEnvLayer } from "./env-layer";
import { fakeSlack } from "./fake-slack";
import { makeSanityProjectionStub } from "./sanity-projection-stub";
import {
  KvCacheService,
  memoryNamespace,
  TypedKvCacheService,
} from "../cache/kv-cache";
import { BackgroundRunnerService } from "../psd/background";
import { PsdGateService } from "../psd/gate";
import { PsdService, type PsdServiceInterface } from "../psd/service";
import { EmailTransportService } from "../email/resend";
import { EmbeddingService } from "../search/embedding";
import { VectorizeService } from "../search/vectorize";
import { AiAnswerService } from "../search/ai-answer";
import { SearchRateLimiterService } from "../search/rate-limiter";
import {
  SanityMutationService,
  type SanityMutationInterface,
} from "../sanity/mutation";
import { SanityProjectionService } from "../sanity/projection";
import { MatchesHandlers } from "../handlers/matches";
import { OpponentHandlers } from "../handlers/opponent";
import { RankingHandlers } from "../handlers/ranking";
import { RelatedHandlers } from "../handlers/related";
import { SearchHandlers } from "../handlers/search";
import { FormsHandlers } from "../handlers/forms";

// ─── Plain objects, as the PSD transforms and the handlers build them ────────

const KICKOFF = new Date("2099-01-15T15:00:00.000Z");
const team = (id: number, name: string) => ({ id, name });
const match = (id: number) => ({
  id,
  date: KICKOFF,
  time: "15:00",
  home_team: team(1, "KCVV Elewijt"),
  away_team: { ...team(2, "Opponent FC"), score: undefined },
  status: "scheduled" as const,
  is_home: true,
});
const lineupPlayer = {
  name: "Jan Peeters",
  isCaptain: true,
  status: "starter" as const,
};

const psd: PsdServiceInterface = {
  getTeamMatches: () => Effect.succeed([match(1)]),
  getNextMatches: () => Effect.succeed([match(2)]),
  getMatchesWindow: () => Effect.succeed([match(3)]),
  getUpcomingMatches: () => Effect.succeed([match(4)]),
  getMatchDetail: () =>
    Effect.succeed({
      ...match(5),
      lineup: { home: [lineupPlayer], away: [] },
      events: [
        { id: 1, type: "goal" as const, minute: 12, team: "home" as const },
      ],
      hasReport: false,
    }),
  getRanking: () =>
    Effect.succeed([
      {
        competition_id: 1,
        competition_name: "3de Nationale",
        entries: [
          {
            position: 1,
            team_id: 1,
            team_name: "KCVV Elewijt",
            played: 1,
            won: 1,
            drawn: 0,
            lost: 0,
            goals_for: 2,
            goals_against: 0,
            goal_difference: 2,
            points: 3,
          },
        ],
      },
    ]),
  getOpponentHistory: () =>
    Effect.succeed({
      opponent: { id: 2, name: "Opponent FC" },
      summary: { wins: 1, draws: 0, losses: 0, goalsFor: 2, goalsAgainst: 0 },
      matches: [match(6)],
    }),
  getPlayerStats: () =>
    Effect.succeed({
      memberId: 7,
      teams: [
        {
          team: "A",
          gamesPlayed: 1,
          gamesWon: 1,
          gamesEqual: 0,
          gamesLost: 0,
          goals: 1,
          assists: 0,
          yellowCards: 0,
          redCards: 0,
          minutes: 90,
        },
      ],
    }),
  getCurrentSeasonId: () => Effect.succeed(1),
};

const sanityMutation = {
  writeMembershipApplication: () => Effect.void,
  writeDartsSignup: () => Effect.void,
} as unknown as SanityMutationInterface;

// ─── The worker's app layer, with fake services behind the handlers ──────────

/** An empty KV: every read is a miss, every write is kept. */
export const makeKv = () => {
  const store = new Map<string, string>();
  return { store, kv: memoryNamespace(store) };
};

/** The `Clock` of the handler: a `TestClock` that stands at `now` (ms), so a
 * request reads that instant and nothing else. */
const clockAt = (now: number) =>
  Layer.effectDiscard(TestClock.setTime(now)).pipe(
    Layer.provideMerge(TestClock.layer()),
  );

export const buildHandler = (kv: KVNamespace, now: number) => {
  const envLayer = makeTestEnvLayer({
    PSD_CACHE: kv,
    ALLOW_MISSING_FORM_SECRETS: "true",
  });
  const services = Layer.mergeAll(
    Layer.succeed(PsdService, psd),
    EmailTransportService.layerTest(),
    Layer.succeed(EmbeddingService, {
      embed: () => Effect.succeed([0.1, 0.2]),
    }),
    Layer.succeed(VectorizeService, {
      upsert: () => Effect.void,
      deleteByIds: () => Effect.void,
      query: () =>
        Effect.succeed([
          { id: "doc-2", score: 0.9, metadata: { type: "article" } },
        ]),
      getByIds: (ids: string[]) =>
        Effect.succeed(
          ids.map((id) => ({
            id,
            values: [0.1, 0.2],
            metadata: {
              type: "article",
              slug: `slug-${id}`,
              title: `Title ${id}`,
              excerpt: "Excerpt",
            },
          })),
        ),
    }),
    Layer.succeed(AiAnswerService, {
      generateAnswer: () => Effect.succeed("An answer"),
      guessTeam: () => Effect.succeed(null),
    }),
    SearchRateLimiterService.layer,
    Layer.succeed(SanityProjectionService, makeSanityProjectionStub()),
    Layer.succeed(SanityMutationService, sanityMutation),
    TypedKvCacheService.layer,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        PsdGateService.layerMemory(),
        BackgroundRunnerService.layerTest,
        // A client that answers nothing real, so no request of these tests
        // reaches the network.
        fakeSlack().layer,
      ),
    ),
    Layer.provideMerge(KvCacheService.layer),
    Layer.provideMerge(envLayer),
    Layer.provideMerge(clockAt(now)),
  );

  return HttpRouter.toWebHandler(
    HttpApiBuilder.layer(PsdApi).pipe(
      Layer.provide([
        MatchesHandlers,
        OpponentHandlers,
        RankingHandlers,
        RelatedHandlers,
        SearchHandlers,
        FormsHandlers,
      ]),
      HttpRouter.provideRequest(services),
      Layer.provide(services),
      Layer.provide(HttpServer.layerServices),
    ),
  );
};
