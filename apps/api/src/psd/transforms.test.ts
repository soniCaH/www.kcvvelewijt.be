import { describe, it, expect } from "vitest";
import {
  mapGameStatus,
  isUnknownGameStatus,
  mapCompetitionLabel,
  resolveCompetitionType,
  buildCompetitionLabelMap,
  computeOpponentSummary,
  deriveMatchTeamLabel,
  derivePsdTeamLabel,
  deriveOwnClubId,
  isSelfMatch,
  transformPsdGame,
  resolveIsHome,
  transformPsdMatchDetail,
  transformPsdRankingEntry,
  stripPsdName,
  normaliseClubName,
  psdGameToMs,
  hidesScores,
  withoutScores,
  withoutDetailScores,
} from "./transforms";
import type { Match } from "@kcvv/api-contract";
import type { PsdGame, PsdCompetition } from "./schemas";
import { CLUB_VENUE } from "./venue";

describe("resolveCompetitionType", () => {
  const obj = (type: string): PsdGame["competitionType"] =>
    ({ id: 1, name: null, type }) as PsdGame["competitionType"];

  it("maps OFFICIAL (PSD's league code) to 'league'", () => {
    expect(resolveCompetitionType(obj("OFFICIAL"))).toBe("league");
  });

  it("maps LEAGUE synonym to 'league'", () => {
    expect(resolveCompetitionType(obj("LEAGUE"))).toBe("league");
  });

  it("maps CUP to 'cup' and FRIENDLY to 'friendly'", () => {
    expect(resolveCompetitionType(obj("CUP"))).toBe("cup");
    expect(resolveCompetitionType(obj("FRIENDLY"))).toBe("friendly");
  });

  it("maps TOURNAMENT to 'tournament'", () => {
    expect(resolveCompetitionType(obj("TOURNAMENT"))).toBe("tournament");
  });

  it("maps an object type with no member of its own to 'other'", () => {
    expect(resolveCompetitionType(obj("INTERNATIONAL"))).toBe("other");
  });

  it("maps a plain-string (inlined match-detail label) to 'other'", () => {
    // The /games/{id}/info endpoint returns a resolved display string like
    // "Croky Cup"/"Competitie" — unclassifiable without banned label-matching.
    expect(resolveCompetitionType("Competitie")).toBe("other");
    expect(resolveCompetitionType("Croky Cup")).toBe("other");
  });

  it("maps null/undefined to 'other'", () => {
    expect(resolveCompetitionType(null)).toBe("other");
    expect(resolveCompetitionType(undefined)).toBe("other");
  });
});

describe("mapGameStatus", () => {
  it("returns 'finished' for status 0 with goals", () => {
    expect(mapGameStatus(0, 3, 1)).toBe("finished");
  });

  it("returns 'scheduled' for status 0 with no goals", () => {
    expect(mapGameStatus(0, null, null)).toBe("scheduled");
  });

  it("returns 'scheduled' for status 0 while one of the two scores is missing", () => {
    expect(mapGameStatus(0, 3, null)).toBe("scheduled");
    expect(mapGameStatus(0, null, 1)).toBe("scheduled");
  });

  it("returns 'forfeited' for status 1", () => {
    expect(mapGameStatus(1, null, null)).toBe("forfeited");
  });

  it("returns 'postponed' for status 2", () => {
    expect(mapGameStatus(2, null, null)).toBe("postponed");
  });

  it("returns 'stopped' for status 3", () => {
    expect(mapGameStatus(3, null, null)).toBe("stopped");
  });

  it("returns 'cancelled' when cancelled regardless of status (PSD code 0)", () => {
    expect(mapGameStatus(0, 3, 1, true)).toBe("cancelled");
  });

  it("falls back to 'scheduled' for unknown status code", () => {
    expect(mapGameStatus(99, null, null)).toBe("scheduled");
  });

  it("returns 'cancelled' for unknown status code when cancelled", () => {
    expect(mapGameStatus(99, null, null, true)).toBe("cancelled");
  });

  it("distinguishes 'cancelled' (cancelled flag) from 'postponed' (PSD code 2)", () => {
    expect(mapGameStatus(0, null, null, true)).toBe("cancelled");
    expect(mapGameStatus(2, null, null, false)).toBe("postponed");
  });
});

describe("isUnknownGameStatus", () => {
  it("returns false for known codes 0–3", () => {
    expect(isUnknownGameStatus(0)).toBe(false);
    expect(isUnknownGameStatus(1)).toBe(false);
    expect(isUnknownGameStatus(2)).toBe(false);
    expect(isUnknownGameStatus(3)).toBe(false);
  });

  it("returns true for unknown codes", () => {
    expect(isUnknownGameStatus(99)).toBe(true);
    expect(isUnknownGameStatus(-1)).toBe(true);
  });
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const club = { id: 1, name: "FC Test" };

const makePsdGame = (overrides: Partial<PsdGame> = {}): PsdGame => {
  return {
    id: 100,
    status: 0,
    date: "2026-03-15 00:00",
    time: "15:00",
    goalsHomeTeam: null,
    goalsAwayTeam: null,
    homeClub: club,
    awayClub: { id: 2, name: "FC Other" },
    ...overrides,
  } as PsdGame;
};

// ─── Date validation via public APIs ─────────────────────────────────────────

describe("psdGameToMs — strict date validation", () => {
  it("accepts a valid date", () => {
    expect(() => psdGameToMs(makePsdGame())).not.toThrow();
  });

  it("rejects a rolled-over day (Feb 30 → Mar 2)", () => {
    expect(() =>
      psdGameToMs(makePsdGame({ date: "2026-02-30 00:00", time: "15:00" })),
    ).toThrow("Invalid date string");
  });

  it("rejects month 13", () => {
    expect(() =>
      psdGameToMs(makePsdGame({ date: "2026-13-01 00:00", time: "15:00" })),
    ).toThrow("Invalid date string");
  });

  it("rejects hour 25", () => {
    expect(() =>
      psdGameToMs(makePsdGame({ date: "2026-03-15 00:00", time: "25:00" })),
    ).toThrow("Invalid date string");
  });

  it("rejects minute 60", () => {
    expect(() =>
      psdGameToMs(makePsdGame({ date: "2026-03-15 00:00", time: "15:60" })),
    ).toThrow("Invalid date string");
  });
});

describe("transformPsdGame — strict date validation", () => {
  it("returns a Match for a valid game", () => {
    const match = transformPsdGame(makePsdGame());
    expect(match.id).toBe(100);
    expect(match.status).toBe("scheduled");
  });

  it("throws on rolled-over date (Jan 32 → Feb 1)", () => {
    expect(() =>
      transformPsdGame(makePsdGame({ date: "2026-01-32 00:00" })),
    ).toThrow("Invalid date string");
  });

  it("throws on month 0", () => {
    expect(() =>
      transformPsdGame(makePsdGame({ date: "2026-00-15 00:00" })),
    ).toThrow("Invalid date string");
  });
});

describe("transformPsdMatchDetail — strict date validation", () => {
  it("returns a MatchDetail for a valid response", () => {
    const detail = transformPsdMatchDetail({
      general: {
        id: 200,
        date: "2026-03-15 15:00",
        homeClub: club,
        awayClub: { id: 2, name: "FC Other" },
        goalsHomeTeam: 2,
        goalsAwayTeam: 1,
        status: 0,
        viewGameReport: true,
      },
    } as never);
    expect(detail.id).toBe(200);
    expect(detail.status).toBe("finished");
    expect(detail.is_placeholder).toBeUndefined();
  });

  it("marks a self-match as a placeholder — the detail endpoint needs no team context, unlike is_home", () => {
    const detail = transformPsdMatchDetail({
      general: {
        id: 202,
        date: "2026-03-15 15:00",
        homeClub: club,
        awayClub: club,
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        status: 0,
        viewGameReport: false,
      },
    } as never);
    expect(detail.is_placeholder).toBe(true);
  });

  it("throws on rolled-over date (Apr 31 → May 1)", () => {
    expect(() =>
      transformPsdMatchDetail({
        general: {
          id: 201,
          date: "2026-04-31 15:00",
          homeClub: club,
          awayClub: { id: 2, name: "FC Other" },
          goalsHomeTeam: null,
          goalsAwayTeam: null,
          status: 0,
          viewGameReport: false,
        },
      } as never),
    ).toThrow("Invalid date string");
  });
});

describe("transformPsdMatchDetail — lineup shirt number (#2532/#2585)", () => {
  // `0` is not a number: PSD sends a literal `0` on the match sheet for a
  // player it never recorded a shirt number for, not a real squad number.
  it("folds a literal `0` from PSD to undefined, not a real shirt number", () => {
    const detail = transformPsdMatchDetail({
      general: {
        id: 300,
        date: "2026-03-15 15:00",
        homeClub: club,
        awayClub: { id: 2, name: "FC Other" },
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        status: 0,
        viewGameReport: false,
      },
      lineup: {
        home: [{ playerName: "De Smet", number: 0, status: "basis" }],
        away: [],
      },
    } as never);
    expect(detail.lineup?.home[0]?.number).toBeUndefined();
  });

  it("keeps a real shirt number, including the lowest valid one", () => {
    const detail = transformPsdMatchDetail({
      general: {
        id: 301,
        date: "2026-03-15 15:00",
        homeClub: club,
        awayClub: { id: 2, name: "FC Other" },
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        status: 0,
        viewGameReport: false,
      },
      lineup: {
        home: [{ playerName: "De Smet", number: 1, status: "basis" }],
        away: [],
      },
    } as never);
    expect(detail.lineup?.home[0]?.number).toBe(1);
  });
});

/** A played match against club 2, with the match sheet a test hands in. */
const detailWith = (sheet: {
  readonly homePlayers?: readonly Record<string, unknown>[];
  readonly events?: readonly Record<string, unknown>[];
}) =>
  transformPsdMatchDetail({
    general: {
      id: 400,
      date: "2026-03-15 15:00",
      homeClub: club,
      awayClub: { id: 2, name: "FC Other" },
      goalsHomeTeam: 1,
      goalsAwayTeam: 0,
      status: 0,
      viewGameReport: true,
    },
    lineup: sheet.homePlayers && { home: sheet.homePlayers, away: [] },
    events: sheet.events,
  } as never);

const cardFor = (playerId: number, subtype: string) => ({
  action: { type: "CARD", subtype },
  minute: 10,
  playerId,
  clubId: club.id,
});

const goalAt = (minute: number | null) => ({
  action: { type: "GOAL" },
  minute,
  clubId: club.id,
});

describe("transformPsdMatchDetail — lineup and events", () => {
  it("puts a player's card on their lineup line, and none on a player without one", () => {
    const detail = detailWith({
      homePlayers: [
        { playerName: "Yellow", playerId: 11 },
        { playerName: "Red", playerId: 12 },
        { playerName: "Two yellows", playerId: 13 },
        { playerName: "No card", playerId: 14 },
      ],
      events: [
        cardFor(11, "yellow"),
        cardFor(12, "red"),
        cardFor(13, "yellow"),
        cardFor(13, "yellow"),
      ],
    });
    expect(detail.lineup?.home.map((p) => p.card)).toEqual([
      "yellow",
      "red",
      "double_yellow",
      undefined,
    ]);
  });

  it.each([
    ["basis", false, "starter"],
    ["basis", true, "substituted"],
    ["invaller", false, "substitute"],
    ["invaller", true, "subbed_in"],
    ["bank", false, "substitute"],
    ["bank", true, "subbed_in"],
    ["wissel", false, "substituted"],
    ["wissel", true, "substituted"],
    ["iets anders", false, "unknown"],
  ])("reads PSD status %s (changed: %s) as %s", (status, changed, expected) => {
    const detail = detailWith({
      homePlayers: [{ playerName: "De Smet", status, changed }],
    });
    expect(detail.lineup?.home[0]?.status).toBe(expected);
  });

  it("names a captain only when PSD does", () => {
    const detail = detailWith({
      homePlayers: [
        { playerName: "Captain", captain: true },
        { playerName: "Not said" },
      ],
    });
    expect(detail.lineup?.home.map((p) => p.isCaptain)).toEqual([true, false]);
  });

  it("leaves out an event with no minute", () => {
    const detail = detailWith({ events: [goalAt(null), goalAt(55)] });
    expect(detail.events?.map((e) => e.minute)).toEqual([55]);
  });
});

describe("deriveOwnClubId", () => {
  const kcvv = { id: 1235, name: "KCVV Elewijt" };
  const opponentA = { id: 456, name: "FC Opponent A" };
  const opponentB = { id: 789, name: "FC Opponent B" };

  it("returns the common club ID from two games", () => {
    const games = [
      makePsdGame({ homeClub: kcvv, awayClub: opponentA }),
      makePsdGame({ homeClub: opponentB, awayClub: kcvv }),
    ];
    expect(deriveOwnClubId(games)).toBe(1235);
  });

  it("detects own club when always away", () => {
    const games = [
      makePsdGame({ homeClub: opponentA, awayClub: kcvv }),
      makePsdGame({ homeClub: opponentB, awayClub: kcvv }),
    ];
    expect(deriveOwnClubId(games)).toBe(1235);
  });

  it("detects own club when always home", () => {
    const games = [
      makePsdGame({ homeClub: kcvv, awayClub: opponentA }),
      makePsdGame({ homeClub: kcvv, awayClub: opponentB }),
    ];
    expect(deriveOwnClubId(games)).toBe(1235);
  });

  it("handles same opponent in first two games (cup home-and-away)", () => {
    const games = [
      makePsdGame({ homeClub: kcvv, awayClub: opponentA }),
      makePsdGame({ homeClub: opponentA, awayClub: kcvv }),
    ];
    expect(deriveOwnClubId(games)).toBe(1235);
  });

  it("returns undefined for fewer than 2 games", () => {
    expect(deriveOwnClubId([])).toBeUndefined();
    expect(deriveOwnClubId([makePsdGame()])).toBeUndefined();
  });
});

describe("transformPsdGame — ownClubId fallback for is_home", () => {
  it("uses ownClubId when homeTeamId is absent", () => {
    const game = makePsdGame({
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 456, name: "FC Other" },
    });
    const match = transformPsdGame(game, { ownClubId: 1235 });
    expect(match.is_home).toBe(true);
  });

  it("detects away via ownClubId when homeTeamId is absent", () => {
    const game = makePsdGame({
      homeClub: { id: 456, name: "FC Other" },
      awayClub: { id: 1235, name: "KCVV Elewijt" },
    });
    const match = transformPsdGame(game, { ownClubId: 1235 });
    expect(match.is_home).toBe(false);
  });

  it("prefers homeTeamId over ownClubId when both available", () => {
    const game = makePsdGame({
      teamId: 7,
      homeTeamId: 7,
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 456, name: "FC Other" },
    });
    const match = transformPsdGame(game, { ownClubId: 1235 });
    expect(match.is_home).toBe(true);
  });

  it("is_home undefined without ownClubId or homeTeamId", () => {
    const game = makePsdGame();
    const match = transformPsdGame(game);
    expect(match.is_home).toBeUndefined();
  });
});

describe("resolveIsHome", () => {
  it("compares homeTeamId with the queried team when both are known", () => {
    expect(resolveIsHome(7, 7, 100, 100)).toBe(true);
    expect(resolveIsHome(8, 7, 100, 100)).toBe(false);
  });

  it("falls back to the home club vs ownClubId when queriedTeamId is null", () => {
    expect(resolveIsHome(7, null, 100, 100)).toBe(true);
    expect(resolveIsHome(7, null, 200, 100)).toBe(false);
  });

  it("is undefined when neither team ids nor ownClubId can decide", () => {
    expect(resolveIsHome(null, null, 100, undefined)).toBeUndefined();
  });
});

describe("isSelfMatch (#2606)", () => {
  // The AC mandates the derivation be "guarded so that both ids being null
  // or undefined does not read as a self-match" — kept even though
  // `PsdGame`'s club ids are non-nullable at the type level, since the guard
  // is the acceptance criterion, not a workaround for a type gap.
  it.each([
    [1235, 1235, true, "equal ids"],
    [1235, 456, false, "different ids"],
    [null, null, false, "both null"],
    [undefined, undefined, false, "both undefined"],
    [null, 1235, false, "only the away id present"],
    [1235, undefined, false, "only the home id present"],
  ] as const)("(%s, %s) → %s — %s", (home, away, expected, _label) => {
    expect(isSelfMatch(home, away)).toBe(expected);
  });
});

describe("transformPsdGame — is_placeholder (#2606)", () => {
  it("marks a self-match as a placeholder", () => {
    const game = makePsdGame({
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 1235, name: "KCVV Elewijt" },
    });
    expect(transformPsdGame(game).is_placeholder).toBe(true);
  });

  it("leaves is_placeholder undefined (not false) for a normal fixture, so the sparse JSON drops the key", () => {
    const game = makePsdGame({
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 456, name: "FC Other" },
    });
    expect(transformPsdGame(game).is_placeholder).toBeUndefined();
  });
});

describe("transformPsdGame — venue (#2491)", () => {
  it("stamps the club's own ground for a home fixture (is_home: true)", () => {
    const game = makePsdGame({ teamId: 7, homeTeamId: 7 });
    expect(transformPsdGame(game).is_home).toBe(true);
    expect(transformPsdGame(game).venue).toBe(CLUB_VENUE);
  });

  it("carries no venue for an away fixture (is_home: false)", () => {
    const game = makePsdGame({ teamId: 7, homeTeamId: 3, awayTeamId: 7 });
    expect(transformPsdGame(game).is_home).toBe(false);
    expect(transformPsdGame(game).venue).toBeUndefined();
  });

  it("carries no venue when is_home is unresolved (undefined) — never treated as home", () => {
    const game = makePsdGame();
    expect(transformPsdGame(game).is_home).toBeUndefined();
    expect(transformPsdGame(game).venue).toBeUndefined();
  });

  it("never claims the ground for a pitch-reservation placeholder, even when is_home resolves true", () => {
    const game = makePsdGame({
      teamId: 7,
      homeTeamId: 7,
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 1235, name: "KCVV Elewijt" },
    });
    expect(transformPsdGame(game).is_placeholder).toBe(true);
    expect(transformPsdGame(game).venue).toBeUndefined();
  });

  it("never claims the ground for an unconfirmed tournament fixture with no result yet", () => {
    const game = makePsdGame({
      teamId: 7,
      homeTeamId: 7,
      competitionType: { id: 9, name: null, type: "TOURNAMENT" } as never,
      goalsHomeTeam: null,
      goalsAwayTeam: null,
    });
    expect(transformPsdGame(game).venue).toBeUndefined();
  });
});

describe("mapCompetitionLabel", () => {
  describe("prefers PSD name over type-code mapping for all types", () => {
    it("uses name for LEAGUE when available", () => {
      expect(mapCompetitionLabel("LEAGUE", "3de Nationale")).toBe(
        "3de Nationale",
      );
    });

    it("uses name for OFFICIAL when available", () => {
      expect(mapCompetitionLabel("OFFICIAL", "3de Provinciale C")).toBe(
        "3de Provinciale C",
      );
    });

    it("uses name for CUP when available", () => {
      expect(mapCompetitionLabel("CUP", "Beker van Brabant")).toBe(
        "Beker van Brabant",
      );
    });

    it("uses name for FRIENDLY when available", () => {
      expect(mapCompetitionLabel("FRIENDLY", "Oefenwedstrijd")).toBe(
        "Oefenwedstrijd",
      );
    });

    it("uses name for TOURNAMENT when available", () => {
      expect(mapCompetitionLabel("TOURNAMENT", "Paastornooi")).toBe(
        "Paastornooi",
      );
    });

    it("uses name for INTERNATIONAL when available", () => {
      expect(mapCompetitionLabel("INTERNATIONAL", "UEFA Nations League")).toBe(
        "UEFA Nations League",
      );
    });

    it("ignores whitespace-only name", () => {
      expect(mapCompetitionLabel("OFFICIAL", "   ")).toBe("Competitie");
    });
  });

  describe("falls back to Dutch label when name is absent", () => {
    it("maps LEAGUE to 'Competitie'", () => {
      expect(mapCompetitionLabel("LEAGUE", null)).toBe("Competitie");
    });

    it("maps OFFICIAL to 'Competitie'", () => {
      expect(mapCompetitionLabel("OFFICIAL", null)).toBe("Competitie");
    });

    it("maps CUP to 'Beker'", () => {
      expect(mapCompetitionLabel("CUP", null)).toBe("Beker");
    });

    it("maps FRIENDLY to 'Vriendschappelijk'", () => {
      expect(mapCompetitionLabel("FRIENDLY", null)).toBe("Vriendschappelijk");
    });

    it("maps TOURNAMENT to 'Tornooi'", () => {
      expect(mapCompetitionLabel("TOURNAMENT", null)).toBe("Tornooi");
    });

    it("maps INTERNATIONAL to 'Internationaal'", () => {
      expect(mapCompetitionLabel("INTERNATIONAL", null)).toBe("Internationaal");
    });

    it("falls back to raw type for truly unknown codes", () => {
      expect(mapCompetitionLabel("SOMETHING_NEW", null)).toBe("SOMETHING_NEW");
    });
  });

  it("is case-insensitive on the type code", () => {
    expect(mapCompetitionLabel("official", null)).toBe("Competitie");
    expect(mapCompetitionLabel("Official", null)).toBe("Competitie");
  });
});

describe("buildCompetitionLabelMap", () => {
  const comp = (
    id: number,
    overrides: Partial<PsdCompetition> = {},
  ): PsdCompetition =>
    ({ id, type: "CUP", name: null, ...overrides }) as PsdCompetition;

  it("resolves the Dutch label from labelTranslations (cups have null name)", () => {
    const map = buildCompetitionLabelMap([
      comp(9, {
        labelTranslations: [
          { language: "fr", value: "Coupe du Brabant" },
          { language: "nl", value: "Beker van Brabant" },
          { language: "vls", value: "Beker van Brabant" },
        ],
      }),
      comp(11, {
        labelTranslations: [{ language: "nl", value: "Croky Cup" }],
      }),
    ]);
    expect(map).toEqual({ 9: "Beker van Brabant", 11: "Croky Cup" });
  });

  it("prefers nl, then falls back to vls", () => {
    const map = buildCompetitionLabelMap([
      comp(12, {
        labelTranslations: [{ language: "vls", value: "Beker van Vlaanderen" }],
      }),
    ]);
    expect(map[12]).toBe("Beker van Vlaanderen");
  });

  it("falls back to `name` when no translations are present", () => {
    const map = buildCompetitionLabelMap([
      comp(3, { type: "FRIENDLY", name: "vriendschappelijk" }),
    ]);
    expect(map[3]).toBe("vriendschappelijk");
  });

  it("omits competitions with neither a translation nor a name", () => {
    const map = buildCompetitionLabelMap([comp(1, { type: "OFFICIAL" })]);
    expect(map).toEqual({});
  });
});

describe("deriveMatchTeamLabel", () => {
  it("returns alpha opponent designations verbatim", () => {
    expect(deriveMatchTeamLabel("A")).toBe("A");
    expect(deriveMatchTeamLabel("B")).toBe("B");
    expect(deriveMatchTeamLabel("U23")).toBe("U23");
    expect(deriveMatchTeamLabel("U21")).toBe("U21");
  });

  it("omits the club's own numeric team code", () => {
    expect(deriveMatchTeamLabel("1")).toBeUndefined();
    expect(deriveMatchTeamLabel("2")).toBeUndefined();
    expect(deriveMatchTeamLabel("21")).toBeUndefined();
  });

  it("omits null / undefined / blank codes", () => {
    expect(deriveMatchTeamLabel(null)).toBeUndefined();
    expect(deriveMatchTeamLabel(undefined)).toBeUndefined();
    expect(deriveMatchTeamLabel("  ")).toBeUndefined();
  });
});

describe("derivePsdTeamLabel (#3235)", () => {
  it.each([
    ["Eerste Elftallen A", "A", "A-Ploeg"],
    ["Eerste Elftallen B", "A", "B-Ploeg"],
    // Reserven shares the senior "A" age bracket in PSD, but its name has no
    // " A"/" B" suffix — it must not fall into the A-Ploeg branch (#3235: this
    // was the actual cause of the homepage agenda's stray "A-Ploeg" chip).
    ["Reserven", "A", "Reserven"],
    // A youth squad whose own name happens to end " A" must not be read as a
    // senior suffix — that check only applies when `age` is itself "A"
    // (docs/domain-reference.md's own example).
    ["KCVVE U15 A", "U15", "U15 A"],
    // PSD names carry stray spaces around the club prefix.
    ["KCVVE  U11 ", "U11", "U11"],
    // Two same-age squads must not collapse to one label.
    ["KCVVE U8 Wit", "U8", "U8 Wit"],
    ["KCVVE U8 Groen", "U8", "U8 Groen"],
    ["KCVVE U10", "U10", "U10"],
    ["KCVVE U10P", "U10", "U10P"],
    // The team's own name, not its federation age bracket, is the label —
    // this team's PSD age is "U17" but its name says "U16".
    ["KCVVE U16", "U17", "U16"],
    // Casing: PSD's own capitalisation is inconsistent between siblings
    // ("U7 WIT" vs "U8 Wit", "U9 groen" vs "U8 Groen") — every alphabetic
    // word of 3+ letters is normalised to title case.
    ["KCVVE U7 WIT", "U7", "U7 Wit"],
    ["KCVVE U9 groen", "U9", "U9 Groen"],
    // An age-code token stays untouched by the casing rule even though it
    // starts with a letter — it carries a digit, so it never matches the
    // letters-only pattern.
    ["KCVVE U9P", "U9", "U9P"],
    // Short abbreviations (< 3 letters) are left alone too, so a club name
    // like "FC Weitse Gans" doesn't come out "Fc Weitse Gans".
    ["FC WEITSE GANS", "A", "FC Weitse Gans"],
    // Stripping the "KCVVE" prefix (or trimming a blank name) can leave
    // nothing — fall back to the PSD age rather than an empty label.
    ["KCVVE", "U12", "U12"],
    ["   ", "U9", "U9"],
  ])("derivePsdTeamLabel(%j, %j) -> %j", (name, age, expected) => {
    expect(derivePsdTeamLabel(name, age)).toBe(expected);
  });

  // The triage brief's AC: no two teams from the production team list may
  // share a label. Real names + ages, read-only from Sanity/PSD, 2026-09-28.
  it("gives every team in the production list its own, distinct label", () => {
    const productionTeams: [name: string, age: string][] = [
      ["Eerste Elftallen A", "A"],
      ["Eerste Elftallen B", "A"],
      ["Reserven", "A"],
      ["FC WEITSE GANS", "A"],
      ["KCVVE  U6", "U6"],
      ["KCVVE U5", "U5"],
      ["KCVVE U7", "U7"],
      ["KCVVE U7 WIT", "U7"],
      ["KCVVE U8 Wit", "U8"],
      ["KCVVE U8 Groen", "U8"],
      ["KCVVE  U9", "U9"],
      ["KCVVE U9P", "U9"],
      ["KCVVE U9 groen", "U9"],
      ["KCVVE U10", "U10"],
      ["KCVVE U10P", "U10"],
      ["KCVVE  U11 ", "U11"],
      ["KCVVE U12", "U12"],
      ["KCVVE  U13", "U13"],
      ["KCVVE U14", "U14"],
      ["KCVVE  U15", "U15"],
      ["KCVVE U16", "U17"],
      ["KCVVE U17", "U17"],
      ["KCVVE U19", "U19"],
      ["KCVVE U21", "U21"],
    ];
    const labels = productionTeams.map(([name, age]) =>
      derivePsdTeamLabel(name, age),
    );

    expect(new Set(labels).size).toBe(labels.length);
    // An age-A team with no " A"/" B" suffix is never "A-Ploeg" (Reserven's
    // own bug), regardless of what other senior-age teams exist alongside it.
    expect(derivePsdTeamLabel("Reserven", "A")).toBe("Reserven");
    expect(derivePsdTeamLabel("FC WEITSE GANS", "A")).toBe("FC Weitse Gans");
  });
});

describe("transformPsdGame — competition label + team designation", () => {
  it("resolves a cup's specific name via the competition-label map", () => {
    const game = makePsdGame({
      competitionType: {
        id: 9,
        name: null,
        type: "CUP",
      } as PsdGame["competitionType"],
    });
    const match = transformPsdGame(game, {
      competitionLabels: { 9: "Beker van Brabant" },
    });
    expect(match.competition).toBe("Beker van Brabant");
  });

  it("falls back to the generic label when the cup id is not in the map", () => {
    const game = makePsdGame({
      competitionType: {
        id: 9,
        name: null,
        type: "CUP",
      } as PsdGame["competitionType"],
    });
    expect(transformPsdGame(game).competition).toBe("Beker");
    expect(transformPsdGame(game, { competitionLabels: {} }).competition).toBe(
      "Beker",
    );
  });

  it("surfaces the normalized competitionType from the season-games object form", () => {
    // League play carries a division name in `competition` (not "Competitie"),
    // so list consumers must gate on the structured `competitionType` instead.
    const league = makePsdGame({
      competitionType: {
        id: 5,
        name: "3de Nationale",
        type: "OFFICIAL",
      } as PsdGame["competitionType"],
    });
    const leagueMatch = transformPsdGame(league);
    expect(leagueMatch.competition).toBe("3de Nationale");
    expect(leagueMatch.competitionType).toBe("league");

    const cup = makePsdGame({
      competitionType: {
        id: 9,
        name: null,
        type: "CUP",
      } as PsdGame["competitionType"],
    });
    expect(transformPsdGame(cup).competitionType).toBe("cup");
  });

  it("attaches the opponent team designation, omitting the own numeric code", () => {
    // KCVV (home, code "1") vs opponent away "U23"
    const match = transformPsdGame(
      makePsdGame({ homeTeam: "1", awayTeam: "U23" }),
    );
    expect(match.home_team.team_label).toBeUndefined();
    expect(match.away_team.team_label).toBe("U23");
  });

  it("leaves team_label undefined when codes are absent", () => {
    const match = transformPsdGame(makePsdGame());
    expect(match.home_team.team_label).toBeUndefined();
    expect(match.away_team.team_label).toBeUndefined();
  });
});

// ─── Club-name casing ────────────────────────────────────────────────────────

describe("normaliseClubName", () => {
  it("uppercases federation prefixes", () => {
    expect(normaliseClubName("Ksc Blankenberge")).toBe("KSC Blankenberge");
    expect(normaliseClubName("Kfc Eppegem")).toBe("KFC Eppegem");
    expect(normaliseClubName("Kvk Ieper")).toBe("KVK Ieper");
    expect(normaliseClubName("K Sp Amicii Tange")).toBe("K SP Amicii Tange");
    expect(normaliseClubName("Kws Club Lauwe")).toBe("KWS Club Lauwe");
  });

  it("uppercases a prefix wherever it sits in the name", () => {
    expect(normaliseClubName("Yellow Red Kv Mechelen")).toBe(
      "Yellow Red KV Mechelen",
    );
    expect(normaliseClubName("Peutie Fc")).toBe("Peutie FC");
  });

  it("capitalises after a hyphen", () => {
    expect(normaliseClubName("Erpe-mere United")).toBe("Erpe-Mere United");
    expect(normaliseClubName("Kvv St-denijs Sport")).toBe(
      "KVV St-Denijs Sport",
    );
  });

  it("fixes our own club, including the legacy spaced spelling", () => {
    expect(normaliseClubName("Kcvv Elewijt")).toBe("KCVV Elewijt");
    expect(normaliseClubName("K c v v Elewijt")).toBe("KCVV Elewijt");
  });

  it("leaves ordinary words alone", () => {
    expect(normaliseClubName("Yellow Red Mechelen")).toBe(
      "Yellow Red Mechelen",
    );
    expect(normaliseClubName("Football Club Gullegem")).toBe(
      "Football Club Gullegem",
    );
  });

  it("is idempotent on already-correct names", () => {
    expect(normaliseClubName("KCVV Elewijt")).toBe("KCVV Elewijt");
    expect(normaliseClubName("KSC Blankenberge")).toBe("KSC Blankenberge");
  });
});

describe("transformPsdGame / …MatchDetail / …RankingEntry — club-name casing", () => {
  it("normalises both club names on a game", () => {
    const match = transformPsdGame(
      makePsdGame({
        homeClub: { id: 1235, name: "Kcvv Elewijt" },
        awayClub: { id: 2, name: "Ksc Blankenberge" },
      }),
    );
    expect(match.home_team.name).toBe("KCVV Elewijt");
    expect(match.away_team.name).toBe("KSC Blankenberge");
  });

  it("normalises both club names on a match detail", () => {
    const detail = transformPsdMatchDetail({
      general: {
        id: 200,
        date: "2026-03-15 15:00",
        homeClub: { id: 1235, name: "Kcvv Elewijt" },
        awayClub: { id: 2, name: "Kfc Eppegem" },
        goalsHomeTeam: 2,
        goalsAwayTeam: 1,
        status: 0,
        viewGameReport: true,
      },
    } as never);
    expect(detail.home_team.name).toBe("KCVV Elewijt");
    expect(detail.away_team.name).toBe("KFC Eppegem");
  });

  it("normalises the RESOLVED ranking name, not just one branch", () => {
    // localName wins over name — the normaliser must see the resolved value.
    const withLocal = transformPsdRankingEntry(
      {
        rank: 1,
        team: {
          id: 9,
          club: { id: 2, localName: "Kvk Ieper", name: "Ignored" },
        },
      } as never,
      "https://cdn.example.com",
    );
    expect(withLocal.team_name).toBe("KVK Ieper");

    // …and the `name` fallback is normalised too.
    const withoutLocal = transformPsdRankingEntry(
      {
        rank: 2,
        team: { id: 10, club: { id: 3, localName: null, name: "Ksv Rumbeke" } },
      } as never,
      "https://cdn.example.com",
    );
    expect(withoutLocal.team_name).toBe("KSV Rumbeke");
  });

  it("sets goal_difference to goals scored minus goals conceded", () => {
    const entry = transformPsdRankingEntry(
      {
        rank: 3,
        team: { id: 9, club: { id: 2, localName: "Kvk Ieper", name: "x" } },
        goalsScored: 30,
        goalsConceded: 12,
      } as never,
      "https://cdn.example.com",
    );
    expect(entry.goal_difference).toBe(18);
  });
});

describe("stripPsdName", () => {
  // Every string below was read off `/teams/{id}/ranking` on 2026-08-16 —
  // all 23 competitions the association publishes for this club today.
  it.each([
    [
      "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
      "3de Afdeling Voetb Vl A",
    ],
    [
      "Voetbal : Voetbal Vlaanderen - 4 Provinciaal Vl Brab C",
      "4 Provinciaal Vl Brab C",
    ],
    [
      "Voetbal : Voetbal Vlaanderen - Reserven Voetb Vl AH",
      "Reserven Voetb Vl AH",
    ],
    ["Voetbal : Voetbal Vlaanderen - Gewestelijk U13 BJ", "Gewestelijk U13 BJ"],
    // A different bond in the prefix.
    ["Voetbal : Nationale - Croky Cup - Hommes", "Croky Cup"],
    // Hyphens inside the reeks name survive — the prefix stops at the first one.
    [
      "Voetbal : Voetbal Vlaanderen - 1e Ploegen 3-4 Prov - Hommes",
      "1e Ploegen 3-4 Prov",
    ],
    [
      "Voetbal : Voetbal Vlaanderen - B v Brab Heren B-ploegen",
      "B v Brab Heren B-ploegen",
    ],
    // Not observed yet, but the women's suffix is specced alongside Hommes.
    [
      "Voetbal : Voetbal Vlaanderen - Gewestelijk U13 BJ - Femmes",
      "Gewestelijk U13 BJ",
    ],
  ])("strips %s", (raw, expected) => {
    expect(stripPsdName(raw)).toBe(expected);
  });

  it("returns the input unchanged when neither pattern matches", () => {
    expect(stripPsdName("3e Nationale VV A")).toBe("3e Nationale VV A");
    expect(stripPsdName("Gewestelijk U13")).toBe("Gewestelijk U13");
  });

  it("never blanks a name — a bare prefix falls back to the raw string", () => {
    expect(stripPsdName("Voetbal : Voetbal Vlaanderen - ")).toBe(
      "Voetbal : Voetbal Vlaanderen - ",
    );
  });
});

describe("hidesScores (#3428)", () => {
  // Owner decision 2026-10-07: U6 to U13 show no score; U14 and up do.
  it("hides U6 through U13", () => {
    for (const age of ["U6", "U7", "U9", "U10", "U13"]) {
      expect(hidesScores(age), age).toBe(true);
    }
  });

  it("shows U14 and up, and the senior sides", () => {
    for (const age of ["U14", "U15", "U17", "U21", "A", "B"]) {
      expect(hidesScores(age), age).toBe(false);
    }
  });

  it("shows when the age is missing — no band, no gate", () => {
    expect(hidesScores(undefined)).toBe(false);
    expect(hidesScores(null)).toBe(false);
    expect(hidesScores("")).toBe(false);
  });

  it("reads the band whatever its case or padding", () => {
    expect(hidesScores(" u10 ")).toBe(true);
  });
});

describe("withoutScores (#3428)", () => {
  const played = transformPsdGame(
    makePsdGame({ goalsHomeTeam: 4, goalsAwayTeam: 2 }),
  );

  it("drops both scores and keeps the status", () => {
    const hidden = withoutScores(played);
    expect(played.status).toBe("finished");
    expect(hidden.status).toBe("finished");
    expect("score" in hidden.home_team).toBe(false);
    expect("score" in hidden.away_team).toBe(false);
    expect(hidden.home_team.name).toBe(played.home_team.name);
  });

  it("drops goal events — a goal list reveals the score — and keeps the rest", () => {
    const hidden = withoutScores({
      ...played,
      hasReport: true,
      events: [
        { id: 1, type: "goal" as const, minute: 10, team: "home" as const },
        {
          id: 2,
          type: "yellow_card" as const,
          minute: 20,
          team: "away" as const,
        },
      ],
    });
    expect(hidden.events?.map((e) => e.type)).toEqual(["yellow_card"]);
  });

  it("adds no events key to a match that had none", () => {
    expect("events" in withoutScores(played)).toBe(false);
  });
});

describe("withoutDetailScores (#3428)", () => {
  it("claims no report when the report was only goals", () => {
    const hidden = withoutDetailScores(detailWith({ events: [goalAt(10)] }));
    expect(hidden.events).toBeUndefined();
    expect(hidden.hasReport).toBe(false);
  });

  it("keeps the report of a match that still has a lineup to show", () => {
    const hidden = withoutDetailScores(
      detailWith({
        homePlayers: [{ playerName: "De Smet" }],
        events: [goalAt(10)],
      }),
    );
    expect(hidden.events).toBeUndefined();
    expect(hidden.hasReport).toBe(true);
  });
});

describe("transformPsdGame — hideScores (#3428)", () => {
  it("strips the score and keeps the finished status when asked", () => {
    const match = transformPsdGame(
      makePsdGame({ goalsHomeTeam: 4, goalsAwayTeam: 2 }),
      { hideScores: true },
    );
    expect(match.status).toBe("finished");
    expect(match.home_team.score).toBeUndefined();
    expect(match.away_team.score).toBeUndefined();
  });

  it("keeps the score by default", () => {
    const match = transformPsdGame(
      makePsdGame({ goalsHomeTeam: 4, goalsAwayTeam: 2 }),
    );
    expect(match.home_team.score).toBe(4);
  });
});

describe("computeOpponentSummary", () => {
  const makeMatch = (overrides: Partial<Match> = {}): Match =>
    ({
      id: 1,
      date: new Date("2026-03-15T15:00:00Z"),
      status: "finished",
      is_home: true,
      home_team: { id: 1, name: "KCVV Elewijt", score: 0 },
      away_team: { id: 2, name: "FC Other", score: 0 },
      ...overrides,
    }) as Match;

  const scored = (home: number, away: number, overrides: Partial<Match> = {}) =>
    makeMatch({
      home_team: { id: 1, name: "KCVV Elewijt", score: home },
      away_team: { id: 2, name: "FC Other", score: away },
      ...overrides,
    });

  it("skips a match that has scores but is not finished", () => {
    expect(
      computeOpponentSummary([
        scored(3, 1, { status: "postponed" }),
        scored(2, 0, { status: "stopped" }),
      ]),
    ).toEqual({ wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  });

  it("skips a finished match with only one of the two scores", () => {
    expect(
      computeOpponentSummary([
        makeMatch({ home_team: { id: 1, name: "KCVV Elewijt" } }),
        makeMatch({ away_team: { id: 2, name: "FC Other" } }),
      ]),
    ).toEqual({ wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  });

  it("skips a finished match when it is not known which side is ours", () => {
    expect(
      computeOpponentSummary([scored(1, 2, { is_home: undefined })]),
    ).toEqual({ wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  });

  it("counts a win, a draw and a loss each in their own column", () => {
    expect(
      computeOpponentSummary([scored(2, 1), scored(1, 1), scored(0, 3)]),
    ).toEqual({ wins: 1, draws: 1, losses: 1, goalsFor: 3, goalsAgainst: 5 });
  });
});
