/**
 * The word-lid loader over `SanityService.layerTest` (#3995, ADR 0003): the
 * real query function runs; a failed read degrades to no contacts.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { FORM_ROUTING_CONTACTS_QUERY } from "@/lib/repositories/form-routing.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import { loadWordLidPage } from "./loader";

describe("loadWordLidPage", () => {
  it.effect("names the holder of each role's contact box", () =>
    Effect.gen(function* () {
      const { contacts } = yield* loadWordLidPage().pipe(
        Effect.provide(
          SanityService.layerTest({
            [FORM_ROUTING_CONTACTS_QUERY]: {
              speler: {
                functionTitle: "Voorzitter",
                holder: { firstName: "An", lastName: "Peeters" },
              },
              jeugdspeler: null,
              vrijwilliger: null,
              trainer: null,
              scheidsrechter: null,
            },
          }),
        ),
      );
      expect(contacts).toEqual({
        speler: { name: "An Peeters", functionTitle: "Voorzitter" },
      });
    }),
  );

  it.effect(
    "degrades a failed read to no contacts, so the form still renders",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const { contacts } = yield* loadWordLidPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [FORM_ROUTING_CONTACTS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: new Error("down") })),
            }),
          ),
        );
        expect(contacts).toEqual({});
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
      }),
  );
});
