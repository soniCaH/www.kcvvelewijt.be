import { Context, Effect, Layer, Schema as S } from "effect";
import { FetchHttpClient } from "effect/http";
import type { BffError } from "../psd/errors";
import { makePsdHttpClient, readPsdJson } from "../psd/http-client";
import {
  PsdClubStaffMember,
  PsdMember,
  PsdMembersPageSchema,
  PsdQuicksearchStaffPageSchema,
  PsdTeam,
  PsdTeamsSchema,
} from "../psd/schemas-player-team";

export interface PsdTeamClientInterface {
  readonly getRawTeams: () => Effect.Effect<readonly PsdTeam[], BffError>;
  readonly getRawMembers: (
    teamId: number,
  ) => Effect.Effect<readonly PsdMember[], BffError>;
  readonly getRawStaff: (
    teamId: number,
  ) => Effect.Effect<readonly PsdMember[], BffError>;
  readonly getRawClubStaff: () => Effect.Effect<
    readonly PsdClubStaffMember[],
    BffError
  >;
}

const make = Effect.gen(function* () {
  const client = yield* makePsdHttpClient;

  // Every PSD call passes the global gate first, exactly as the read path
  // does: the token is taken in the shared client (`psd/http-client.ts`).
  // The nightly sync fans out across two concurrency boundaries — `runSync`
  // runs members+staff at 2, and `paginateAll` below runs the remaining pages
  // at 3 — so without a token those six in-flight calls sat entirely outside
  // the ≤5/s worldwide budget (#2318).
  //
  // Pacing only. This does NOT put the sync inside PSD incident alerting:
  // `gate.reportOutcome` is called from the `TypedKvCacheService` refresh path
  // (`cache/kv-cache.ts`) alone, and the sync never goes through one — its
  // only gate call is the token, which also counts the call (#3490). A sync that
  // fails against a 429-ing PSD still opens no PSD incident — deliberate,
  // see `psd/job-alert.ts`'s doc comment and apps/api/CLAUDE.md. It DOES
  // now ping Slack: `worker.ts`'s `scheduled()` reports the outcome to the
  // separate, debounced job-failure signal (#2870), which never touches
  // `IncidentTracker` and cannot escalate the read path's serve-stale logs.
  //
  // `path` is relative to PSD_API_BASE_URL. A missing credential fails the
  // job with a typed error naming the var (#3880).
  const countedFetch = <A, I>(path: string, schema: S.Codec<A, I>) =>
    client.get(path).pipe(Effect.flatMap(readPsdJson(schema)));

  // Fetch every page of a Spring-pageable endpoint: read page 0 to learn
  // totalPages, then fetch the rest at bounded concurrency. `fetchPage` owns
  // the URL, schema, and any envelope-unwrapping (e.g. `.playerList`).
  const paginateAll = <T>(
    fetchPage: (
      page: number,
    ) => Effect.Effect<
      { readonly totalPages: number; readonly content: readonly T[] },
      BffError
    >,
  ) =>
    Effect.gen(function* () {
      const firstPage = yield* fetchPage(0);
      if (firstPage.totalPages <= 1) return firstPage.content;

      const remainingPages = yield* Effect.all(
        Array.from({ length: firstPage.totalPages - 1 }, (_, i) =>
          fetchPage(i + 1).pipe(Effect.map((page) => page.content)),
        ),
        { concurrency: 3 },
      );

      return [...firstPage.content, ...remainingPages.flat()];
    });

  return PsdTeamClientService.of({
    getRawTeams: Effect.fn("PsdTeamClientService.getRawTeams")(function* () {
      return yield* countedFetch("/teams", PsdTeamsSchema);
    }),
    getRawMembers: Effect.fn("PsdTeamClientService.getRawMembers")(function* (
      teamId: number,
    ) {
      return yield* paginateAll((page) =>
        countedFetch(
          `/teams/${teamId}/members?page=${page}`,
          PsdMembersPageSchema,
        ),
      );
    }),
    getRawStaff: Effect.fn("PsdTeamClientService.getRawStaff")(function* (
      teamId: number,
    ) {
      return yield* paginateAll((page) =>
        countedFetch(
          `/teams/${teamId}/staff?page=${page}`,
          PsdMembersPageSchema,
        ),
      );
    }),
    // Club-wide staff search — nested `playerList` wrapper. Adds ~2 PSD calls;
    // called once per sync cycle only.
    getRawClubStaff: Effect.fn("PsdTeamClientService.getRawClubStaff")(
      function* () {
        return yield* paginateAll((page) =>
          countedFetch(
            `/members/quicksearch/status/staff?page=${page}&size=100`,
            PsdQuicksearchStaffPageSchema,
          ).pipe(Effect.map((r) => r.playerList)),
        );
      },
    ),
  });
});

export class PsdTeamClientService extends Context.Service<
  PsdTeamClientService,
  PsdTeamClientInterface
>()("@kcvv/api/PsdTeamClientService") {
  static readonly layerWithoutDependencies = Layer.effect(
    PsdTeamClientService,
    make,
  );
  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(FetchHttpClient.layer),
  );
}
