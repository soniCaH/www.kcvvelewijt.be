import { Effect } from "effect";
import { defineQuery } from "groq";
import type { MembershipRole } from "@kcvv/api-contract";
import { SanityService } from "../sanity/sanity-service";
import type { FORM_ROUTING_CONTACTS_QUERY_RESULT } from "../sanity/sanity.types";

// ─── GROQ Query ──────────────────────────────────────────────────────────────

// Same rules as the BFF's `FORM_ROUTING_QUERY` (apps/api/src/sanity/projection.ts),
// which names the holder in the emails: an inactive box is vacant, archived and
// dangling members are skipped, and only the first live member is named. The
// card and the mails must agree.
export const FORM_ROUTING_CONTACTS_QUERY =
  defineQuery(`*[_type == "formRoutingConfig"][0]{
  "speler": spelerContact->{
    "functionTitle": title,
    "holder": select(active == true => coalesce(members[defined(@->_id) && @->archived != true], [])[0]->{ firstName, lastName })
  },
  "jeugdspeler": jeugdspelerContact->{
    "functionTitle": title,
    "holder": select(active == true => coalesce(members[defined(@->_id) && @->archived != true], [])[0]->{ firstName, lastName })
  },
  "vrijwilliger": vrijwilligerContact->{
    "functionTitle": title,
    "holder": select(active == true => coalesce(members[defined(@->_id) && @->archived != true], [])[0]->{ firstName, lastName })
  },
  "trainer": trainerContact->{
    "functionTitle": title,
    "holder": select(active == true => coalesce(members[defined(@->_id) && @->archived != true], [])[0]->{ firstName, lastName })
  },
  "scheidsrechter": scheidsrechterContact->{
    "functionTitle": title,
    "holder": select(active == true => coalesce(members[defined(@->_id) && @->archived != true], [])[0]->{ firstName, lastName })
  }
}`);

// ─── Types ───────────────────────────────────────────────────────────────────

/** The box holder a confirmation names; `functionTitle` is null when the box has no title. */
export interface MembershipContact {
  name: string;
  functionTitle: string | null;
}

/** A role with no entry has no nameable holder: the card keeps today's sentence. */
export type MembershipContacts = Partial<
  Record<MembershipRole, MembershipContact>
>;

// ─── Mapping ─────────────────────────────────────────────────────────────────

const ROLES: readonly MembershipRole[] = [
  "speler",
  "jeugdspeler",
  "vrijwilliger",
  "trainer",
  "scheidsrechter",
];

// Writer Rule: a vacant box or a holder without a name yields no contact,
// never an empty name.
const toMembershipContacts = (
  data: FORM_ROUTING_CONTACTS_QUERY_RESULT,
): MembershipContacts => {
  const contacts: { -readonly [R in MembershipRole]?: MembershipContact } = {};
  for (const role of ROLES) {
    const box = data?.[role];
    const name = [box?.holder?.firstName, box?.holder?.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ");
    if (name) {
      contacts[role] = {
        name,
        functionTitle: box?.functionTitle?.trim() || null,
      };
    }
  }
  return contacts;
};

// ─── Query ───────────────────────────────────────────────────────────────────

/**
 * Who holds each role's contact box (#3640): a plain query function that
 * requires `SanityService` (ADR 0002, #3995). `FormRoutingRepository` is gone:
 * the tag forwarded one call to one query.
 */
export const findMembershipContacts = Effect.fn("findMembershipContacts")(
  function* () {
    const sanity = yield* SanityService;
    const data = yield* sanity.query(FORM_ROUTING_CONTACTS_QUERY);
    return toMembershipContacts(data);
  },
);
