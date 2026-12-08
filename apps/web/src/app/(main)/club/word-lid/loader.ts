/**
 * The word-lid page's data (#3995, ADR 0003): who holds each role's contact
 * box, so the confirmation card can name them (#3640). `page.tsx` runs it; a
 * test gives it `SanityService.layerTest`.
 *
 * The contacts are a section of the page, not its subject: a failed read
 * degrades to no contacts, which the card renders as today's generic
 * sentence, and never blocks the form (#2433 rule 3).
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import {
  findMembershipContacts,
  type MembershipContacts,
} from "@/lib/repositories/form-routing.repository";

export interface WordLidPageData {
  readonly contacts: MembershipContacts;
}

export const loadWordLidPage = Effect.fn("loadWordLidPage")(function* () {
  const contacts = yield* degradeSection(
    findMembershipContacts(),
    {},
    "[word-lid] contact-box lookup failed; the card keeps the generic sentence.",
  );
  return { contacts } satisfies WordLidPageData;
});
