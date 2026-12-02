/**
 * SPIKE #3960 — Effect 3 side. Throwaway, never merged.
 *
 *   tsx spike-3960/run.ts gen    <fixtures.json>
 *   tsx spike-3960/run.ts serve  <port> <fixtures.json> <server-log.jsonl>
 *   tsx spike-3960/run.ts client <baseUrl> <fixtures.json> <client-out.jsonl>
 *
 * `serve` is the real `PsdApi` contract behind stub handlers: the wire format
 * comes from the contract and `HttpApiBuilder`, not from a handler body.
 * `client` is the web's own client shape (`HttpApiClient.make(PsdApi)` plus
 * `guardDeclaredErrorBody`) and its permanent-or-transient tag list.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  Arbitrary,
  Effect,
  Either,
  FastCheck,
  Layer,
  Schema as S,
} from "effect";
import {
  FetchHttpClient,
  HttpApiBuilder,
  HttpApiClient,
  HttpClient,
  HttpClientRequest,
  HttpServer,
  type HttpServerRequest,
} from "@effect/platform";
import {
  PsdApi,
  MatchesArray,
  MatchDetail,
  PlayerSeasonStats,
  OpponentHistory,
  RankingTableArray,
  RelatedItem,
  SearchResponse,
  TeamGuessResponse,
  MembershipResponse,
  DartsSignupResponse,
  DartsSpotsResponse,
  HttpServiceUnavailable,
  HttpBadGateway,
  HttpNotFound,
  HttpTooManyRequests,
  HttpBadRequest,
} from "@kcvv/api-contract";
import { guardDeclaredErrorBody } from "../src/lib/effect/guard-declared-error-body";
import { PERMANENT_BFF_TAGS } from "../src/lib/effect/classify-bff-failure";
import { ids, runRaw, serve, typedCases } from "./shared.mjs";

const SUCCESS: Record<string, S.Schema<unknown, unknown>> = {
  getMatchesByTeam: MatchesArray,
  getNextMatches: MatchesArray,
  getMatchesWindow: MatchesArray,
  getUpcomingMatches: MatchesArray,
  getMatchDetail: MatchDetail,
  getPlayerStats: PlayerSeasonStats,
  getOpponentHistory: OpponentHistory,
  getRanking: RankingTableArray,
  getRelated: S.Array(RelatedItem),
  search: SearchResponse,
  teamGuess: TeamGuessResponse,
  membershipForm: MembershipResponse,
  dartsSignup: DartsSignupResponse,
  dartsSpots: DartsSpotsResponse,
} as never;

const [mode, a, b, c] = process.argv.slice(2);

// ---- gen: 20 samples per success schema, kept only when JSON can carry them
const gen = (file: string) => {
  const fixtures = Object.fromEntries(
    Object.entries(SUCCESS).map(([name, schema]) => {
      const samples = FastCheck.sample(Arbitrary.make(schema), {
        numRuns: 60,
        seed: 3960,
      }).flatMap((value) => {
        const encoded = S.encodeUnknownEither(schema)(value);
        if (Either.isLeft(encoded)) return [];
        const wire = JSON.parse(JSON.stringify(encoded.right)) as unknown;
        return Either.isRight(S.decodeUnknownEither(schema)(wire)) ? [wire] : [];
      });
      return [name, samples.slice(0, 20)];
    }),
  );
  writeFileSync(file, JSON.stringify(fixtures, null, 1));
  console.log(
    Object.entries(fixtures)
      .map(([k, v]) => `${k}: ${v.length}`)
      .join(", "),
  );
};

// ---- serve
const ERRORS: Record<string, () => unknown> = {
  HttpServiceUnavailable: () => new HttpServiceUnavailable({ error: "boom" }),
  HttpBadGateway: () => new HttpBadGateway({ error: "boom" }),
  HttpNotFound: () => new HttpNotFound({ error: "boom" }),
  HttpTooManyRequests: () => new HttpTooManyRequests({ error: "boom" }),
  HttpBadRequest: () =>
    new HttpBadRequest({ error: "boom", fields: { email: "Ongeldig" } }),
  "HttpBadRequest:nofields": () => new HttpBadRequest({ error: "boom" }),
};

const startServer = (port: number, fixturesFile: string, logFile: string) => {
  const fixtures = JSON.parse(readFileSync(fixturesFile, "utf8")) as Record<
    string,
    unknown[]
  >;
  const inputs = new Map<string, unknown>();
  const stub =
    (name: string) =>
    (args: {
      request: HttpServerRequest.HttpServerRequest;
      path?: unknown;
      urlParams?: unknown;
      payload?: unknown;
    }) =>
      Effect.suspend(() => {
        const scenario = args.request.headers["x-scenario"] ?? "ok:0";
        inputs.set(args.request.headers["x-case"] ?? "", {
          path: args.path,
          query: args.urlParams,
          payload: args.payload,
        });
        if (scenario === "die") return Effect.die("spike defect");
        if (scenario.startsWith("err:"))
          return Effect.fail(ERRORS[scenario.slice(4)]!());
        const i = Number(scenario.split(":")[1] ?? 0);
        return Effect.succeed(
          S.decodeUnknownSync(SUCCESS[name]!)(fixtures[name]![i]),
        );
      }) as never;

  const groups = Layer.mergeAll(
    HttpApiBuilder.group(PsdApi, "matches", (h) =>
      h
        .handle("getMatchesByTeam", stub("getMatchesByTeam"))
        .handle("getNextMatches", stub("getNextMatches"))
        .handle("getMatchesWindow", stub("getMatchesWindow"))
        .handle("getUpcomingMatches", stub("getUpcomingMatches"))
        .handle("getMatchDetail", stub("getMatchDetail"))
        .handle("getPlayerStats", stub("getPlayerStats")),
    ),
    HttpApiBuilder.group(PsdApi, "opponent", (h) =>
      h.handle("getOpponentHistory", stub("getOpponentHistory")),
    ),
    HttpApiBuilder.group(PsdApi, "ranking", (h) =>
      h.handle("getRanking", stub("getRanking")),
    ),
    HttpApiBuilder.group(PsdApi, "related", (h) =>
      h.handle("getRelated", stub("getRelated")),
    ),
    HttpApiBuilder.group(PsdApi, "search", (h) =>
      h.handle("search", stub("search")).handle("teamGuess", stub("teamGuess")),
    ),
    HttpApiBuilder.group(PsdApi, "forms", (h) =>
      h
        .handle("membershipForm", stub("membershipForm"))
        .handle("dartsSignup", stub("dartsSignup"))
        .handle("dartsSpots", stub("dartsSpots")),
    ),
  );
  // Same call as apps/api/src/index.ts.
  const { handler } = HttpApiBuilder.toWebHandler(
    Layer.mergeAll(
      HttpApiBuilder.api(PsdApi).pipe(Layer.provide(groups)),
      HttpServer.layerContext,
    ),
  );
  serve(handler, port, logFile, inputs);
};

// ---- client
const describe = (e: unknown) => {
  const x = e as Record<string, any>;
  return {
    _tag: x._tag,
    permanent: (PERMANENT_BFF_TAGS as readonly string[]).includes(x._tag),
    error: x.error,
    fields: x.fields,
    reason: typeof x.reason === "string" ? x.reason : x.reason?._tag,
    status: x.response?.status ?? x.reason?.response?.status,
  };
};

const runClient = (baseUrl: string, fixturesFile: string, outFile: string) => {
  const fixtures = JSON.parse(readFileSync(fixturesFile, "utf8")) as Record<
    string,
    unknown[]
  >;
  const current = { id: "", scenario: "" };
  const program = Effect.gen(function* () {
    const client = yield* HttpApiClient.make(PsdApi, {
      baseUrl,
      transformClient: (client) =>
        guardDeclaredErrorBody(client).pipe(
          HttpClient.mapRequest((req) => {
            const tagged = HttpClientRequest.setHeaders(req, {
              "x-case": current.id,
              "x-scenario": current.scenario,
            });
            if (current.scenario !== "badpath") return tagged;
            return current.id.startsWith("getRelated")
              ? HttpClientRequest.setUrlParam(tagged, "id", "bad id!")
              : HttpClientRequest.setUrl(
                  tagged,
                  tagged.url.replace(/\d+(?=(\/detail)?$)/, "abc"),
                );
          }),
        ),
    });
    const call = (name: string, i: number): Effect.Effect<unknown, unknown> => {
      const { id, clubId, relatedId, limit } = ids(i);
      switch (name) {
        case "getMatchesByTeam":
          return client.matches.getMatchesByTeam({ path: { teamId: id } });
        case "getNextMatches":
          return client.matches.getNextMatches({});
        case "getMatchesWindow":
          return client.matches.getMatchesWindow({});
        case "getUpcomingMatches":
          return client.matches.getUpcomingMatches({});
        case "getMatchDetail":
          return client.matches.getMatchDetail({ path: { matchId: id } });
        case "getPlayerStats":
          return client.matches.getPlayerStats({ path: { memberId: id } });
        case "getOpponentHistory":
          return client.opponent.getOpponentHistory({
            path: { teamId: id, clubId },
          });
        case "getRanking":
          return client.ranking.getRanking({ path: { teamId: id } });
        default:
          return client.related.getRelated({
            urlParams: { id: relatedId, limit },
          });
      }
    };
    const lines: string[] = [];
    for (const k of typedCases(fixtures)) {
      current.id = k.id;
      current.scenario = k.scenario;
      const result = yield* call(k.name, k.i).pipe(
        Effect.match({
          onSuccess: (ok) => ({ ok }),
          onFailure: (e) => ({ fail: describe(e) }),
        }),
        Effect.catchAllDefect((d) => Effect.succeed({ defect: String(d) })),
      );
      lines.push(JSON.stringify({ id: k.id, ...result }));
    }
    writeFileSync(outFile, lines.join("\n") + "\n");
    console.log(`typed cases run: ${lines.length}`);
  }).pipe(Effect.provide(FetchHttpClient.layer));
  return Effect.runPromise(program).then(() => runRaw(baseUrl, fixtures));
};

if (mode === "gen") gen(a!);
else if (mode === "serve") startServer(Number(a), b!, c!);
else if (mode === "client") void runClient(a!, b!, c!);
else throw new Error("mode: gen | serve | client");
