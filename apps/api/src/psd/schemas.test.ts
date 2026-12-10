import { describe, it, expect } from "vitest";
import { Schema as S } from "effect";
import {
  PsdMatchDetailResponse,
  PsdRankingArray,
  PsdRankingEntry,
} from "./schemas";

describe("PsdMatchDetailResponse", () => {
  it("decodes a response without lineup", () => {
    const raw = {
      general: {
        id: 1,
        date: "2025-01-15 15:00",
        homeClub: { id: 123, name: "KCVV Elewijt" },
        awayClub: { id: 456, name: "Opponent FC" },
        goalsHomeTeam: 3,
        goalsAwayTeam: 1,
        competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
        viewGameReport: true,
        status: 1,
      },
    };
    const result = S.decodeUnknownSync(PsdMatchDetailResponse)(raw);
    expect(result.general.id).toBe(1);
    expect(result.lineup).toBeUndefined();
  });

  it("decodes a response with null lineup, substitutes, events, and viewGameReport", () => {
    const raw = {
      general: {
        id: 2,
        date: "2026-05-15 20:00",
        homeClub: { id: 123, name: "KCVV Elewijt" },
        awayClub: { id: 456, name: "Opponent FC" },
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
        viewGameReport: null,
        status: 0,
      },
      lineup: null,
      substitutes: null,
      events: null,
    };
    const result = S.decodeUnknownSync(PsdMatchDetailResponse)(raw);
    expect(result.general.id).toBe(2);
    expect(result.lineup).toBeNull();
    expect(result.substitutes).toBeNull();
    expect(result.events).toBeNull();
    expect(result.general.viewGameReport).toBeNull();
  });
});

describe("PsdRankingArray", () => {
  it("decodes a ranking response", () => {
    const raw = [
      {
        id: 222464,
        name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
        type: "OFFICIAL",
        teams: [
          {
            id: 1,
            rank: 1,
            matchesPlayed: 20,
            wins: 15,
            draws: 3,
            losses: 2,
            goalsScored: 45,
            goalsConceded: 20,
            points: 48,
            team: {
              id: 101,
              club: {
                id: 123,
                localName: "KCVV Elewijt",
                name: "KCVV Elewijt",
              },
            },
          },
        ],
      },
    ];
    const result = S.decodeUnknownSync(PsdRankingArray)(raw);
    // The competition id is the only stable key for a phase (#2589).
    expect(result[0]?.id).toBe(222464);
    expect(result[0]?.teams).toHaveLength(1);
    // teams are unknown items — decode individually to verify shape
    const entry = S.decodeUnknownSync(PsdRankingEntry)(result[0]?.teams[0]);
    expect(entry.rank).toBe(1);
  });
});
