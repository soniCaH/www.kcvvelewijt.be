/**
 * What the request seeds the `/kalender` widget with (#3382, #3480, #3788,
 * #3875).
 */
import { describe, expect, it } from "vitest";
import { readCalendarInitialState } from "./initial-state";

const request = (headers: Record<string, string> = {}) => new Headers(headers);

describe("readCalendarInitialState", () => {
  it("takes the first of a repeated type, the same as a single one", () => {
    expect(
      readCalendarInitialState({ type: ["a", "b"] }, request()).initialType,
    ).toBe("a");
    expect(readCalendarInitialState({ type: "a" }, request()).initialType).toBe(
      "a",
    );
  });

  it("takes the first of a repeated view", () => {
    expect(
      readCalendarInitialState({ view: ["week", "month"] }, request())
        .initialView,
    ).toBe("week");
  });

  it.each([
    [
      "a single value, handed over raw for the widget to validate",
      "102",
      "102",
    ],
    ["a repeated param, narrowed to its first value", ["1", "2"], "1"],
    ["an absent param", undefined, undefined],
  ])("reads ?abonneer= as %s", (_label, abonneer, expected) => {
    expect(
      readCalendarInitialState({ abonneer }, request()).initialAbonneer,
    ).toBe(expected);
  });

  it("starts on the phone layout for a mobile client hint", () => {
    expect(
      readCalendarInitialState({}, request({ "sec-ch-ua-mobile": "?1" }))
        .initialIsPhone,
    ).toBe(true);
  });

  it("starts on the phone layout for a phone UA without a hint", () => {
    expect(
      readCalendarInitialState(
        {},
        request({
          "user-agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        }),
      ).initialIsPhone,
    ).toBe(true);
  });

  it("starts on the desktop layout for a desktop client", () => {
    expect(
      readCalendarInitialState({}, request({ "sec-ch-ua-mobile": "?0" }))
        .initialIsPhone,
    ).toBe(false);
  });
});
