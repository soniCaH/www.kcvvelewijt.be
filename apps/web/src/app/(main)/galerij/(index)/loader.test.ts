/**
 * The `/galerij` loader over `SanityService.layerTest` (#3994, ADR 0003): the
 * rows are typed by Sanity typegen and the real mapper runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { GALLERIES_QUERY } from "@/lib/repositories/photoGallery.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { GALLERIES_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { decodeGalleriesWindow, loadGalleriesWindow } from "./loader";

const row = (id: string): GALLERIES_QUERY_RESULT[number] => ({
  id,
  title: `Galerij ${id}`,
  slug: `galerij-${id}`,
  publishedAt: "2026-09-01",
  imageCount: 3,
  coverUrl: null,
  coverLqip: null,
});

const load = (
  range: { offset: number; limit: number },
  rows: GALLERIES_QUERY_RESULT,
) =>
  loadGalleriesWindow(range).pipe(
    Effect.provide(SanityService.layerTest({ [GALLERIES_QUERY]: rows })),
  );

describe("loadGalleriesWindow", () => {
  it.effect(
    "asks for one row more than the window, to learn if more follow",
    () =>
      Effect.gen(function* () {
        const sent: Record<string, unknown>[] = [];
        yield* loadGalleriesWindow({ offset: 24, limit: 12 }).pipe(
          Effect.provide(
            SanityService.layerTest({
              [GALLERIES_QUERY]: (params) => {
                sent.push(params);
                return Effect.succeed([]);
              },
            }),
          ),
        );
        expect(sent).toEqual([{ offset: 24, end: 37 }]);
      }),
  );

  it.effect("trims the extra row and says more galleries follow", () =>
    Effect.gen(function* () {
      const { items, hasMore } = yield* load({ offset: 0, limit: 2 }, [
        row("a"),
        row("b"),
        row("c"),
      ]);
      expect(items.map((g) => g.id)).toEqual(["a", "b"]);
      expect(hasMore).toBe(true);
    }),
  );

  it.effect("says nothing follows when the window is not full", () =>
    Effect.gen(function* () {
      const { items, hasMore } = yield* load({ offset: 0, limit: 2 }, [
        row("a"),
      ]);
      expect(items).toHaveLength(1);
      expect(hasMore).toBe(false);
    }),
  );

  it.effect("formats the date in Dutch on the server", () =>
    Effect.gen(function* () {
      const { items } = yield* load({ offset: 0, limit: 2 }, [
        row("a"),
        { ...row("b"), publishedAt: "" },
      ]);
      expect(items[0]?.date).toMatch(/2026/);
      expect(items[1]?.date).toBeUndefined();
    }),
  );

  it.effect(
    "leaves a failed read in the error channel, for the caller to decide",
    () =>
      Effect.gen(function* () {
        const error = yield* loadGalleriesWindow({ offset: 0, limit: 2 }).pipe(
          Effect.provide(
            SanityService.layerTest({
              [GALLERIES_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: "down" })),
            }),
          ),
          Effect.flip,
        );
        expect(error._tag).toBe("SanityReadError");
      }),
  );
});

// `fetchGalleriesAction` is a public POST endpoint: its window is decoded and
// clamped before it reaches GROQ (#3875).
describe("decodeGalleriesWindow, the action's public input (#3875)", () => {
  it.each([
    ["null", null],
    ["a string", "x"],
  ])("rejects %s", (_, input) => {
    expect(() => decodeGalleriesWindow(input)).toThrow();
  });

  it("accepts a window", () => {
    expect(decodeGalleriesWindow({ offset: 0, limit: 12 })).toEqual({
      offset: 0,
      limit: 12,
    });
  });

  it("clamps an oversized window before it reaches the read", () => {
    const window = decodeGalleriesWindow({ offset: 0, limit: 100_000 });

    expect(window.limit).toBeLessThan(100);
    expect(window.limit).toBeGreaterThanOrEqual(1);
  });

  it("clamps a negative offset to the start", () => {
    expect(decodeGalleriesWindow({ offset: -5, limit: 12 }).offset).toBe(0);
  });
});
