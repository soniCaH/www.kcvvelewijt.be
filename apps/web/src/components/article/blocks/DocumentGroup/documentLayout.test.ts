import { describe, expect, it } from "vitest";
import { fullWidthFlags, hasExtra, pageCountLabel } from "./documentLayout";

describe("pageCountLabel", () => {
  it("is singular for one page and plural otherwise", () => {
    expect(pageCountLabel(1)).toBe("1 blad");
    expect(pageCountLabel(4)).toBe("4 bladen");
    expect(pageCountLabel(34)).toBe("34 bladen");
  });
});

describe("hasExtra", () => {
  it("is true only for a non-empty extra", () => {
    expect(hasExtra({})).toBe(false);
    expect(hasExtra({ extra: null })).toBe(false);
    expect(hasExtra({ extra: [] })).toBe(false);
    expect(
      hasExtra({
        extra: [{ _type: "block", _key: "a", children: [] }],
      }),
    ).toBe(true);
  });
});

describe("fullWidthFlags (two-column rows, no empty half row)", () => {
  it("keeps an even group in pairs", () => {
    expect(fullWidthFlags([false, false, false, false])).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("spans a single card", () => {
    expect(fullWidthFlags([false])).toEqual([true]);
  });

  it("spans the last card of an odd group", () => {
    expect(fullWidthFlags([false, false, false])).toEqual([false, false, true]);
  });

  it("spans a card with extra content", () => {
    expect(fullWidthFlags([true, false, false])).toEqual([true, false, false]);
  });

  it("spans the card before a full-width card, which would stand alone in its row", () => {
    // Trots op 55, then the integriteit card with its ethische code, then the
    // voetbal(groot)ouder card: all three span the width.
    expect(fullWidthFlags([false, true, false])).toEqual([true, true, true]);
  });

  it("pairs cards around a full-width card", () => {
    expect(fullWidthFlags([false, false, true, false, false])).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it("handles an empty group", () => {
    expect(fullWidthFlags([])).toEqual([]);
  });
});
