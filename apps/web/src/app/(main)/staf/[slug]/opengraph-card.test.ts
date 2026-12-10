/**
 * The staff member's share card over `SanityService.layerTest` (#3993): a
 * failed read must degrade to the club card, not throw (#2863). The real
 * repository mapper runs.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { STAFF_MEMBER_BY_PSD_ID_QUERY } from "@/lib/repositories/staff.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import { FALLBACK_CARD, loadStaffShareCard } from "./opengraph-card";
import { staffRow, type StaffRow } from "./staff.fixtures";

const load = (
  answer:
    StaffRow | null | (() => Effect.Effect<StaffRow | null, SanityReadError>),
) =>
  loadStaffShareCard("10049").pipe(
    Effect.provide(
      SanityService.layerTest({ [STAFF_MEMBER_BY_PSD_ID_QUERY]: answer }),
    ),
  );

describe("loadStaffShareCard", () => {
  it.effect("names the member, with the first position as the caption", () =>
    Effect.gen(function* () {
      const card = yield* load(
        staffRow({
          organigramPositions: [
            {
              _id: "node-1",
              title: "Voorzitter",
              roleCode: null,
              department: null,
            },
          ],
        }),
      );

      expect(card).toEqual({
        nameTop: "Dennis",
        nameBottom: "Thyssens",
        meta: "Voorzitter",
      });
    }),
  );

  it.effect("has no caption for a member without a position", () =>
    Effect.gen(function* () {
      const card = yield* load(staffRow());

      expect(card).toEqual({ nameTop: "Dennis", nameBottom: "Thyssens" });
    }),
  );

  it.effect("is the club card for an unknown member", () =>
    Effect.gen(function* () {
      expect(yield* load(null)).toEqual(FALLBACK_CARD);
    }),
  );

  it.effect("is the club card, not a throw, when the read fails (#2863)", () =>
    Effect.gen(function* () {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const failed = yield* load(() =>
        Effect.fail(new SanityReadError({ cause: new Error("down") })),
      );
      const died = yield* load(() => Effect.die(new Error("down")));
      warn.mockRestore();

      expect(failed).toEqual(FALLBACK_CARD);
      expect(died).toEqual(FALLBACK_CARD);
    }),
  );
});
