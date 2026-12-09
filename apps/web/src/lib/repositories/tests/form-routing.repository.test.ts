/**
 * The membership contacts read over `SanityService.layerTest` (#3995): the
 * rows are typed by Sanity typegen and the real query function runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import {
  FORM_ROUTING_CONTACTS_QUERY,
  findMembershipContacts,
} from "../form-routing.repository";
import { SanityReadError, SanityService } from "../../sanity/sanity-service";
import type { FORM_ROUTING_CONTACTS_QUERY_RESULT } from "../../sanity/sanity.types";

const read = (answer: FORM_ROUTING_CONTACTS_QUERY_RESULT) =>
  findMembershipContacts().pipe(
    Effect.provide(
      SanityService.layerTest({ [FORM_ROUTING_CONTACTS_QUERY]: answer }),
    ),
  );

const box = (
  functionTitle: string | null,
  holder: { firstName: string | null; lastName: string | null } | null,
) => ({ functionTitle, holder });

const row = (
  overrides: Partial<NonNullable<FORM_ROUTING_CONTACTS_QUERY_RESULT>> = {},
): FORM_ROUTING_CONTACTS_QUERY_RESULT => ({
  speler: null,
  jeugdspeler: null,
  vrijwilliger: null,
  trainer: null,
  scheidsrechter: null,
  ...overrides,
});

describe("findMembershipContacts", () => {
  it.effect("names the holder and function title per role", () =>
    Effect.gen(function* () {
      const contacts = yield* read(
        row({
          vrijwilliger: box("Voorzitter", {
            firstName: " An ",
            lastName: "Peeters",
          }),
        }),
      );
      expect(contacts).toEqual({
        vrijwilliger: { name: "An Peeters", functionTitle: "Voorzitter" },
      });
    }),
  );

  it.effect("keeps a holder whose box has no title, without a title", () =>
    Effect.gen(function* () {
      const contacts = yield* read(
        row({ trainer: box(" ", { firstName: "Jan", lastName: null }) }),
      );
      expect(contacts).toEqual({
        trainer: { name: "Jan", functionTitle: null },
      });
    }),
  );

  const noContact: [string, FORM_ROUTING_CONTACTS_QUERY_RESULT][] = [
    ["no config document", null],
    ["no reference on any role", row()],
    [
      "a vacant box",
      row({ speler: box("Voorzitter", null), trainer: box("Coach", null) }),
    ],
    [
      "a holder without a name",
      row({ speler: box("Voorzitter", { firstName: null, lastName: " " }) }),
    ],
  ];
  for (const [label, data] of noContact) {
    it.effect(`yields no contact for ${label}`, () =>
      Effect.gen(function* () {
        expect(yield* read(data)).toEqual({});
      }),
    );
  }

  it.effect("fails with the typed Sanity error when the read fails", () =>
    Effect.gen(function* () {
      const exit = yield* findMembershipContacts().pipe(
        Effect.provide(
          SanityService.layerTest({
            [FORM_ROUTING_CONTACTS_QUERY]: () =>
              Effect.fail(new SanityReadError({ cause: new Error("boom") })),
          }),
        ),
        Effect.exit,
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
