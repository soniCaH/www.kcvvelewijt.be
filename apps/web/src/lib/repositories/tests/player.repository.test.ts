/**
 * The player queries over `SanityService.layerTest` (#3993): the rows are typed
 * by Sanity typegen, and `fetched` records what each query sends (its params
 * and cache options) and answers it.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import {
  SanityService,
  type GroqCacheOptions,
  type SanityReadError,
} from "../../sanity/sanity-service";
import type {
  PLAYERS_QUERY_RESULT,
  PLAYER_BY_PSD_ID_QUERY_RESULT,
} from "../../sanity/sanity.types";
import {
  KEEPER_PSD_IDS_QUERY,
  PLAYERS_QUERY,
  PLAYER_BY_PSD_ID_QUERY,
  PLAYER_NAME_ROWS_QUERY,
  findKeeperPsdIds,
  findPlayerByPsdId,
  findPlayerNameRows,
  findPlayers,
  __resetKeeperCacheForTests,
  type PlayerVM,
} from "../player.repository";

const fetched =
  vi.fn<
    (
      query: string,
      params: Record<string, unknown>,
      cache: GroqCacheOptions | undefined,
    ) => unknown
  >();

const answer =
  <Q extends string>(query: Q) =>
  (params: Record<string, unknown>, cache: GroqCacheOptions | undefined) =>
    Effect.succeed(fetched(query, params, cache) as never);

const layer = SanityService.layerTest({
  [PLAYERS_QUERY]: answer(PLAYERS_QUERY),
  [PLAYER_BY_PSD_ID_QUERY]: answer(PLAYER_BY_PSD_ID_QUERY),
  [KEEPER_PSD_IDS_QUERY]: answer(KEEPER_PSD_IDS_QUERY),
  [PLAYER_NAME_ROWS_QUERY]: answer(PLAYER_NAME_ROWS_QUERY),
});

const run = <A>(effect: Effect.Effect<A, SanityReadError, SanityService>) =>
  Effect.provide(effect, layer);

// Fixture: a full player row as returned by the GROQ query
const makePlayerRow = (
  overrides: Partial<PLAYERS_QUERY_RESULT[number]> = {},
): PLAYERS_QUERY_RESULT[number] => {
  return {
    _id: "player-1",
    psdId: "12345",
    firstName: "Jan",
    lastName: "Janssens",
    jerseyNumber: 7,
    keeper: false,
    positionPsd: "Middenvelder",
    position: "Aanvaller",
    birthDate: "1995-03-15",
    psdImageUrl: "https://cdn.sanity.io/psd.webp",
    transparentImageUrl: "https://cdn.sanity.io/transparent.webp",
    celebrationImageUrl: "https://cdn.sanity.io/celebration.webp",
    bio: [
      {
        _type: "block",
        _key: "k1",
        children: [{ _type: "span", _key: "s1", text: "Bio text" }],
        style: "normal",
      },
    ],
    ...overrides,
  };
};

describe("player.repository", () => {
  describe("findAll", () => {
    it.effect("maps all PlayerVM fields correctly from GROQ result", () =>
      Effect.gen(function* () {
        const row = makePlayerRow();
        fetched.mockReturnValueOnce([row]);

        const players = yield* run(findPlayers());

        expect(players).toHaveLength(1);
        const p = players[0];
        expect(p).toEqual<PlayerVM>({
          id: "player-1",
          firstName: "Jan",
          lastName: "Janssens",
          position: "Aanvaller",
          number: 7,
          imageUrl: "https://cdn.sanity.io/transparent.webp",
          celebrationImageUrl: "https://cdn.sanity.io/celebration.webp",
          href: "/spelers/12345",
          bio: row.bio,
          birthDate: "1995-03-15",
          metaLabel: "Aanvaller",
        });
      }),
    );

    it.effect("position fallback: keeper flag overrides position", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          makePlayerRow({ keeper: true, position: "Verdediger" }),
        ]);

        const [p] = yield* run(findPlayers());

        expect(p.position).toBe("Keeper");
      }),
    );

    it.effect(
      "position fallback: position → mapped positionPsd → undefined (#2638)",
      () =>
        Effect.gen(function* () {
          // When position is null, falls back to the mapped positionPsd — PSD
          // sends its four `bestPosition` values lowercase, English.
          fetched.mockReturnValueOnce([
            makePlayerRow({
              keeper: false,
              position: null,
              positionPsd: "defender",
            }),
          ]);

          const [p1] = yield* run(findPlayers());
          expect(p1.position).toBe("Verdediger");

          // When both null, position is left undefined — never a generic literal.
          fetched.mockReturnValueOnce([
            makePlayerRow({ keeper: false, position: null, positionPsd: null }),
          ]);

          const [p2] = yield* run(findPlayers());
          expect(p2.position).toBeUndefined();
        }),
    );

    it.effect("maps all four PSD positionPsd values, case-insensitively", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          makePlayerRow({
            _id: "p-gk",
            keeper: false,
            position: null,
            positionPsd: "GOALKEEPER",
          }),
          makePlayerRow({
            _id: "p-def",
            keeper: false,
            position: null,
            positionPsd: "Defender",
          }),
          makePlayerRow({
            _id: "p-mid",
            keeper: false,
            position: null,
            positionPsd: "midfielder",
          }),
          makePlayerRow({
            _id: "p-att",
            keeper: false,
            position: null,
            positionPsd: "attacker",
          }),
        ]);

        const players = yield* run(findPlayers());
        expect(players.map((p) => p.position)).toEqual([
          "Keeper",
          "Verdediger",
          "Middenvelder",
          "Aanvaller",
        ]);
      }),
    );

    it.effect(
      "a future unmapped positionPsd value degrades to undefined, never raw English (#2638)",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce([
            makePlayerRow({
              keeper: false,
              position: null,
              positionPsd: "wing-back",
            }),
          ]);

          const [p] = yield* run(findPlayers());
          expect(p.position).toBeUndefined();
        }),
    );

    it.effect("an inherited key never resolves to a label (#2889 review)", () =>
      Effect.gen(function* () {
        // POSITION_LABELS is an object literal, so a bare index on an inherited
        // key returns Object.prototype's member rather than undefined — and
        // positionPsd is upstream free text. Own properties only.
        fetched.mockReturnValueOnce([
          makePlayerRow({
            keeper: false,
            position: null,
            positionPsd: "__proto__",
          }),
          makePlayerRow({
            keeper: false,
            position: null,
            positionPsd: "constructor",
          }),
          makePlayerRow({
            keeper: false,
            position: null,
            positionPsd: "toString",
          }),
        ]);

        const players = yield* run(findPlayers());
        expect(players.map((p) => p.position)).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
      }),
    );

    it.effect(
      "position fallback: keeper null treated as false, unfilled position stays undefined",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce([
            makePlayerRow({ keeper: null, position: null, positionPsd: null }),
          ]);

          const [p] = yield* run(findPlayers());
          expect(p.position).toBeUndefined();
        }),
    );

    it.effect(
      "imageUrl fallback: transparentImageUrl → psdImageUrl → undefined",
      () =>
        Effect.gen(function* () {
          // Prefers transparentImageUrl
          fetched.mockReturnValueOnce([
            makePlayerRow({
              transparentImageUrl: "https://cdn.sanity.io/transparent.webp",
              psdImageUrl: "https://cdn.sanity.io/psd.webp",
            }),
          ]);

          const [p1] = yield* run(findPlayers());
          expect(p1.imageUrl).toBe("https://cdn.sanity.io/transparent.webp");

          // Falls back to psdImageUrl
          fetched.mockReturnValueOnce([
            makePlayerRow({ transparentImageUrl: null }),
          ]);

          const [p2] = yield* run(findPlayers());
          expect(p2.imageUrl).toBe("https://cdn.sanity.io/psd.webp");

          // Both null → undefined
          fetched.mockReturnValueOnce([
            makePlayerRow({ transparentImageUrl: null, psdImageUrl: null }),
          ]);

          const [p3] = yield* run(findPlayers());
          expect(p3.imageUrl).toBeUndefined();
        }),
    );

    it.effect("null firstName/lastName become empty strings", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          makePlayerRow({ firstName: null, lastName: null }),
        ]);

        const [p] = yield* run(findPlayers());
        expect(p.firstName).toBe("");
        expect(p.lastName).toBe("");
      }),
    );

    it.effect("null optional fields become undefined", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          makePlayerRow({
            jerseyNumber: null,
            birthDate: null,
            bio: null,
          }),
        ]);

        const [p] = yield* run(findPlayers());
        expect(p.number).toBeUndefined();
        expect(p.birthDate).toBeUndefined();
        expect(p.bio).toBeUndefined();
      }),
    );

    it.effect("player with null psdId has undefined href", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([makePlayerRow({ psdId: null })]);

        const [p] = yield* run(findPlayers());
        expect(p.href).toBeUndefined();
      }),
    );
  });

  describe("findPlayerByPsdId", () => {
    it.effect("returns PlayerVM for existing player", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(makePlayerRow({ psdId: "99" }));

        const result = yield* run(findPlayerByPsdId("99"));

        expect(result).not.toBeNull();
        expect(result!.href).toBe("/spelers/99");
      }),
    );

    it.effect("asks for the player by psdId, untagged", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(null);

        yield* run(findPlayerByPsdId("99"));

        expect(fetched).toHaveBeenLastCalledWith(
          PLAYER_BY_PSD_ID_QUERY,
          { psdId: "99" },
          undefined,
        );
      }),
    );

    it.effect("returns null for unknown psdId", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(null);

        const result = yield* run(findPlayerByPsdId("unknown-id"));

        expect(result).toBeNull();
      }),
    );

    it.effect(
      "resolves the team the player plays for, as a routable card",
      () =>
        Effect.gen(function* () {
          const row: NonNullable<PLAYER_BY_PSD_ID_QUERY_RESULT> = {
            ...makePlayerRow({ psdId: "99" }),
            currentTeam: {
              _id: "team-1",
              name: "KCVVE U15",
              displayName: null,
              slug: "kcvve-u15",
              teamImageUrl: "https://cdn.sanity.io/team.webp",
            },
          };
          fetched.mockReturnValueOnce(row);

          const player = yield* run(findPlayerByPsdId("99"));

          expect(player).toMatchObject({
            teamId: "team-1",
            teamSlug: "kcvve-u15",
            teamImageUrl: "https://cdn.sanity.io/team.webp",
            teamLabel: "U15",
            metaLabel: "Aanvaller",
          });
        }),
    );

    it.effect("has no team card for a player without a team", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce({
          ...makePlayerRow({ psdId: "99", position: null, positionPsd: null }),
          currentTeam: null,
        });

        const player = yield* run(findPlayerByPsdId("99"));

        expect(player?.teamId).toBeUndefined();
        expect(player?.teamLabel).toBeUndefined();
        expect(player?.metaLabel).toBeUndefined();
      }),
    );
  });

  describe("findPlayerNameRows", () => {
    it.effect(
      "returns the rows as the query projects them, tagged players",
      () =>
        Effect.gen(function* () {
          const rows = [
            {
              psdId: "12",
              firstName: "Jan",
              lastName: "Janssens",
              archived: null,
            },
          ];
          fetched.mockReturnValueOnce(rows);

          expect(yield* run(findPlayerNameRows())).toEqual(rows);
          expect(fetched).toHaveBeenLastCalledWith(
            PLAYER_NAME_ROWS_QUERY,
            {},
            { revalidate: 60 * 60 * 24, tags: ["players"] },
          );
        }),
    );

    it("asks for archived players too, in a stable order (#4109)", () => {
      // Every player is read (a former player's old link keeps working), each
      // with its `archived` flag so the resolver can prefer a current one, and
      // in psdId order so two current namesakes resolve the same every time.
      expect(PLAYER_NAME_ROWS_QUERY).not.toMatch(/archived\s*!=/);
      expect(PLAYER_NAME_ROWS_QUERY).toMatch(/order\(psdId asc\)/);
      expect(PLAYER_NAME_ROWS_QUERY).toMatch(/\barchived\b/);
    });
  });

  describe("findKeeperPsdIds", () => {
    it.effect("returns the set of keeper PSD ids from the GROQ result", () =>
      Effect.gen(function* () {
        __resetKeeperCacheForTests();
        fetched.mockReturnValueOnce(["12345", "67890", null]);

        const result = yield* run(findKeeperPsdIds());

        expect(result.has("12345")).toBe(true);
        expect(result.has("67890")).toBe(true);
        expect(result.size).toBe(2);
      }),
    );

    it.effect("memoises the result for the cache TTL", () =>
      Effect.gen(function* () {
        __resetKeeperCacheForTests();
        fetched.mockClear();
        fetched.mockReturnValueOnce(["12345"]);

        const first = yield* run(findKeeperPsdIds());
        const second = yield* run(findKeeperPsdIds());

        // The Sanity client should have been hit exactly once across the two
        // calls — the second read came from the module-scope cache.
        expect(fetched).toHaveBeenCalledTimes(1);
        expect(second).toBe(first);
      }),
    );

    it.effect("filters out null and empty-string PSD ids defensively", () =>
      Effect.gen(function* () {
        __resetKeeperCacheForTests();
        fetched.mockReturnValueOnce([null, "", "42"]);

        const result = yield* run(findKeeperPsdIds());

        expect(result.size).toBe(1);
        expect(result.has("42")).toBe(true);
      }),
    );
  });
});
