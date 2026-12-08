import { describe, expect, it } from "vitest";
import { Schema as S } from "effect";
import {
  gameDateString,
  isValidDateString,
  parseDateString,
  readDateString,
} from "../date-string";
import { PsdGame } from "../schemas";

const club = { id: 1, name: "KCVV Elewijt" };
const game = (date: string, time?: string | null) => ({
  id: 1,
  status: 0,
  date,
  time,
  goalsHomeTeam: null,
  goalsAwayTeam: null,
  homeClub: club,
  awayClub: { ...club, id: 2 },
});

describe("gameDateString", () => {
  it("takes the separate time over the time part of the date", () => {
    expect(gameDateString({ date: "2026-03-20 00:00", time: "15:30" })).toBe(
      "2026-03-20 15:30",
    );
  });

  it("falls back to the time part of the date, then to midnight", () => {
    expect(gameDateString({ date: "2026-03-20 14:00", time: null })).toBe(
      "2026-03-20 14:00",
    );
    expect(gameDateString({ date: "2026-03-20" })).toBe("2026-03-20 00:00");
  });
});

describe("isValidDateString", () => {
  it.each(["2026-03-20 15:00", "2026-03-20", "2024-02-29 00:00"])(
    "accepts %s",
    (date) => expect(isValidDateString(date)).toBe(true),
  );

  it.each([
    "garbage",
    "",
    "2026-13-01 00:00",
    "2026-02-30 00:00",
    "2026-03-20 24:00",
    "2026-03-20 ",
  ])("refuses %j", (date) => expect(isValidDateString(date)).toBe(false));
});

describe("a time with stray spaces", () => {
  it("a leading space does not read as midnight", () => {
    const text = gameDateString({ date: "2026-03-20 00:00", time: " 15:00" });
    expect(readDateString(text)?.time).toBe("15:00");
  });

  it("an empty time is refused, not read as midnight", () => {
    const text = gameDateString({ date: "2026-03-20 00:00", time: "" });
    expect(isValidDateString(text)).toBe(false);
  });
});

describe("readDateString and parseDateString", () => {
  it("read the same date; one answers undefined, the other throws", () => {
    expect(readDateString("2026-03-20 15:30")).toEqual(
      parseDateString("2026-03-20 15:30"),
    );
    expect(readDateString("garbage")).toBeUndefined();
    expect(() => parseDateString("garbage")).toThrow("Invalid date string");
  });
});

describe("PsdGame", () => {
  const decodes = (input: unknown) =>
    S.decodeUnknownOption(PsdGame)(input)._tag === "Some";

  it("decodes a game with a readable date", () => {
    expect(decodes(game("2026-03-20 00:00", "15:00"))).toBe(true);
  });

  it("refuses a game whose date, or whose time, cannot be read", () => {
    expect(decodes(game("garbage", "15:00"))).toBe(false);
    expect(decodes(game("2026-03-20 00:00", "99:99"))).toBe(false);
  });
});
