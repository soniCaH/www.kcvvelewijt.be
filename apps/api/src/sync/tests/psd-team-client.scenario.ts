/**
 * The team client's tests, run on Node (`psd-team-client.test.ts`) and in real
 * workerd (`psd-team-client.workerd.test.ts`). The real service runs over a
 * fake `HttpClient` and a gate that records its tokens (#3980).
 */
import { describe, expect, it } from "vitest";
import { Effect, Layer } from "effect";
import { PsdTeamClientService } from "../psd-team-client";
import { PsdGateService } from "../../psd/gate";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";

/**
 * Every call must be covered by a token taken BEFORE it. Under `paginateAll`'s
 * `concurrency: 3` the trace does not strictly alternate, so the invariant is
 * the prefix one: at no point may calls outnumber tokens.
 *
 * Counting alone is not enough: a token taken after the call (PSD hit first,
 * paced afterwards: the defect #2867 fixed) gives the same totals.
 */
const expectEveryCallPaced = (trace: readonly string[]) => {
  for (const [i] of trace.entries()) {
    const prefix = trace.slice(0, i + 1);
    const tokens = prefix.filter((event) => event === "token").length;
    const calls = prefix.length - tokens;
    // Reported as a trace slice so a failure shows where pacing was lost.
    expect(calls <= tokens ? "paced" : `unpaced at [${prefix}]`).toBe("paced");
  }
};

/** The memory gate, with every token recorded in the shared trace. */
const makeCountingGate = (trace: string[], spentToday = 0) =>
  Layer.effect(
    PsdGateService,
    Effect.gen(function* () {
      const real = yield* PsdGateService;
      return PsdGateService.of({
        ...real,
        acquireToken: real.acquireToken.pipe(
          Effect.tap(() => Effect.sync(() => trace.push("token"))),
        ),
        getDailyCount: Effect.succeed(spentToday),
      });
    }),
  ).pipe(Layer.provide(PsdGateService.layerMemory()));

const TEAM = {
  id: 1,
  name: "Team A",
  age: "A",
  gender: "mannen",
  footbelId: 100,
  active: true,
};

const MEMBER = {
  id: 6453,
  firstName: "Jan",
  lastName: "Peeters",
  birthDate: "1990-01-01",
  nationality: "BE",
  profilePictureURL: null,
  keeper: false,
  bestPosition: null,
  active: true,
  status: "speler",
  functionTitle: null,
};

const membersPage = (totalPages: number) => ({
  content: [MEMBER],
  totalElements: totalPages,
  totalPages,
});

/** PSD answers `bodies` in call order; each call lands in the trace. */
const run = <A, E>(
  program: (client: PsdTeamClientService["Service"]) => Effect.Effect<A, E>,
  bodies: readonly unknown[],
  options: { readonly spentToday?: number; readonly budget?: string } = {},
) => {
  const trace: string[] = [];
  const queue = [...bodies];
  const http = fakeHttpClient(() => {
    trace.push("call");
    return Response.json(queue.shift());
  });
  const result = Effect.runPromise(
    Effect.gen(function* () {
      return yield* program(yield* PsdTeamClientService);
    }).pipe(
      Effect.provide(
        PsdTeamClientService.layerWithoutDependencies.pipe(
          Layer.provide(
            Layer.mergeAll(
              http.layer,
              makeCountingGate(trace, options.spentToday),
            ),
          ),
          // Config is read per call, so the env reaches the call, not only
          // the layer build.
          Layer.provideMerge(
            makeTestEnvLayer({ PSD_ONDEMAND_DAILY_BUDGET: options.budget }),
          ),
        ),
      ),
    ),
  );
  return { result, trace, calls: http.calls };
};

export const psdTeamClientScenarios = () => {
  describe("PsdTeamClientService gate pacing", () => {
    it("takes one gate token for getRawTeams, before the call", async () => {
      const { result, trace, calls } = run((c) => c.getRawTeams(), [[TEAM]]);

      expect(await result).toHaveLength(1);
      expect(trace).toEqual(["token", "call"]);
      expect(calls.map((url) => url.pathname)).toEqual(["/teams"]);
    });

    it("takes one token per page across a paginated getRawMembers", async () => {
      // Page 0 announces 3 pages; paginateAll then reads pages 1 and 2 at
      // concurrency 3 — every one of them must still be paced.
      const { result, trace } = run(
        (c) => c.getRawMembers(1),
        [membersPage(3), membersPage(3), membersPage(3)],
      );

      expect(await result).toHaveLength(3);
      expect(trace.filter((e) => e === "token")).toHaveLength(3);
      expect(trace.filter((e) => e === "call")).toHaveLength(3);
      expectEveryCallPaced(trace);
    });

    it("takes one token per page across a paginated getRawStaff", async () => {
      const { result, trace } = run(
        (c) => c.getRawStaff(1),
        [membersPage(2), membersPage(2)],
      );

      await result;
      expect(trace.filter((e) => e === "token")).toHaveLength(2);
      expectEveryCallPaced(trace);
    });
  });

  describe("PsdTeamClientService and the PSD on-demand budget (#3468)", () => {
    it("the cron sync still calls PSD when today's on-demand budget is spent", async () => {
      // The gate's daily count reads far over the budget.
      const { result, trace } = run((c) => c.getRawTeams(), [[TEAM]], {
        spentToday: 9999,
        budget: "600",
      });

      expect(await result).toHaveLength(1);
      expect(trace).toContain("call");
    });
  });
};
