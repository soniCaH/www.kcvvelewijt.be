/**
 * The `/club/contact` loader over `SanityService.layerTest` (#4116, ADR 0003):
 * the rows are typed by Sanity typegen and the real mapping runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { KEY_CONTACTS_QUERY } from "@/lib/repositories/staff.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { KEY_CONTACTS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { loadContactPage } from "./loader";

const load = (answer: KEY_CONTACTS_QUERY_RESULT) =>
  loadContactPage().pipe(
    Effect.provide(SanityService.layerTest({ [KEY_CONTACTS_QUERY]: answer })),
  );

describe("loadContactPage", () => {
  it.effect(
    "maps each node's members to contacts with a role and an email",
    () =>
      Effect.gen(function* () {
        const data = yield* load([
          {
            title: "Voorzitter",
            roleCode: "VZ",
            members: [{ name: "Jan Janssens", email: "jan@kcvv.be" }],
          },
          {
            title: "Secretaris",
            roleCode: "SEC",
            members: [{ name: "Piet Pieters", email: null }],
          },
        ]);
        expect(data.keyContacts).toEqual([
          { role: "Voorzitter", name: "Jan Janssens", email: "jan@kcvv.be" },
        ]);
      }),
  );

  it.effect(
    "has no contacts when the organigram has none of the key roles",
    () =>
      Effect.gen(function* () {
        expect((yield* load([])).keyContacts).toEqual([]);
      }),
  );

  it.effect(
    "leaves a failed read in the error channel, for the page to decide",
    () =>
      Effect.gen(function* () {
        const error = yield* loadContactPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [KEY_CONTACTS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: "down" })),
            }),
          ),
          Effect.flip,
        );
        expect(error._tag).toBe("SanityReadError");
      }),
  );
});
