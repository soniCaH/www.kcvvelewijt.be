/**
 * The `/club/contact` page's data (#4116, ADR 0003): the key contacts the
 * contact grid merges with its static categories.
 *
 * The key-contacts list is this page's entire content: a failed read is left
 * in the error channel, for `page.tsx` to decide.
 */
import { Effect } from "effect";
import { findKeyContacts } from "@/lib/repositories/staff.repository";

export const loadContactPage = Effect.fn("loadContactPage")(function* () {
  const keyContacts = yield* findKeyContacts();
  return { keyContacts };
});

export type ContactPageData = Effect.Success<
  ReturnType<typeof loadContactPage>
>;
