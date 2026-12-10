import { Effect } from "effect";
import { defineQuery } from "groq";
import { SanityService } from "../sanity/sanity-service";
import { SANITY_LIST_REVALIDATE, SANITY_TAGS } from "../sanity/cache-tags";
import type {
  KEY_CONTACTS_QUERY_RESULT,
  ORGANIGRAM_NODES_QUERY_RESULT,
  STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT,
} from "../sanity/sanity.types";
import { ORG_PILLARS, type OrgChartNode } from "@/types/organigram";

// ─── GROQ Queries ────────────────────────────────────────────────────────────

export const ORGANIGRAM_NODES_QUERY =
  defineQuery(`*[_type == "organigramNode" && active == true] | order(coalesce(sortOrder, 9999) asc, title asc) {
  _id,
  title,
  description,
  roleCode,
  pillar,
  department,
  "parentId": select(defined(parentNode) && parentNode->active == true => parentNode->_id, null),
  "members": members[@->archived != true]->{
    "id": _id,
    "name": coalesce(firstName, "") + " " + coalesce(lastName, ""),
    "photoUrl": photo.asset->url + "?w=200&q=80&fm=webp&fit=max",
    "psdImageUrl": psdImage.asset->url + "?w=200&q=80&fm=webp&fit=max",
    email,
    phone,
    "psdId": psdId
  }
}`);

/**
 * The organigram `roleCode` badges whose members are key contacts. A badge is
 * upper case and at most 6 characters (`organigramNode.ts`), and GROQ `in` is
 * case-sensitive: a lower-case code matches no node (#4110).
 */
export const KEY_CONTACT_ROLE_CODES = [
  "VZ",
  "SEC",
  "GC",
  "JVZ",
  "TVJO",
] as const;

export const KEY_CONTACTS_QUERY =
  defineQuery(`*[_type == "organigramNode" && active == true && roleCode in $roleCodes]{
  title,
  roleCode,
  "members": members[@->archived != true && defined(@->email)]->{
    "name": coalesce(firstName, "") + " " + coalesce(lastName, ""),
    email
  }
}[count(members) > 0] | order(title asc)`);

export const STAFF_MEMBER_BY_PSD_ID_QUERY =
  defineQuery(`*[_type == "staffMember" && psdId == $psdId && archived != true][0] {
  _id, psdId, firstName, lastName, email, phone, bio,
  "photoUrl": photo.asset->url + "?w=600&q=80&fm=webp&fit=max",
  "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max",
  "organigramPositions": *[_type == "organigramNode" && ^._id in members[]._ref && active == true] | order(title asc, _id asc) { _id, title, roleCode, department },
  // Reverse lookup: find responsibilities where this staff member is referenced through organigramNode members.
  // primaryContact branch: ^.^ = staffMember (parent of responsibility filter, parent of organigramNode filter).
  // steps branch: ^.^.^ = staffMember (extra caret level because steps[] adds a scope).
  "responsibilityPaths": *[_type == "responsibility" && active == true && defined(slug.current) && slug.current != "" && (primaryContact.organigramNode._ref in *[_type == "organigramNode" && ^.^._id in members[]._ref]._id || count(steps[defined(contact.organigramNode._ref) && contact.organigramNode._ref in *[_type == "organigramNode" && ^.^.^._id in members[]._ref]._id]) > 0)] | order(title asc, _id asc) { title, "slug": slug.current, category, icon }
}`);

// ─── View models ─────────────────────────────────────────────────────────────

export interface KeyContactVM {
  role: string;
  name: string;
  email: string;
}

export const toKeyContactVMs = (
  rows: KEY_CONTACTS_QUERY_RESULT,
): KeyContactVM[] => {
  return rows.flatMap((row) =>
    (row.members ?? []).flatMap((m): KeyContactVM[] => {
      // The query keeps members with an email (`defined(@->email)`); its type cannot say so.
      if (m === null || m.email === null) return [];
      const trimmed = m.name.trim();
      return [
        {
          role: row.title ?? "",
          name: trimmed === "" ? (row.title ?? "") : trimmed,
          email: m.email,
        },
      ];
    }),
  );
};

export interface OrganigramPositionVM {
  _id: string;
  title: string;
  roleCode?: string;
  department?: string;
}

export interface ResponsibilityPathVM {
  title: string;
  slug: string;
  category?: string;
  icon?: string;
}

export interface StaffDetailVM {
  id: string;
  psdId: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  bio?: NonNullable<STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT>["bio"];
  imageUrl?: string;
  /** Canonical URL: /staf/{psdId} */
  href: string;
  organigramPositions: OrganigramPositionVM[];
  responsibilityPaths: ResponsibilityPathVM[];
}

export const toOrgChartNode = (
  node: ORGANIGRAM_NODES_QUERY_RESULT[number],
): OrgChartNode => {
  return {
    id: node._id,
    title: node.title ?? "",
    roleCode: node.roleCode ?? undefined,
    description: node.description ?? undefined,
    pillar: ORG_PILLARS.find((p) => p === node.pillar),
    department: (node.department ?? undefined) as OrgChartNode["department"],
    parentId: node.parentId ?? "club",
    members: (node.members ?? [])
      .filter((m): m is NonNullable<typeof m> => m != null)
      .map((m) => {
        const trimmed = (m.name ?? "").trim();
        const psdId = m.psdId != null ? String(m.psdId).trim() : undefined;
        return {
          id: m.id,
          name: trimmed === "" ? undefined : trimmed,
          // Editorial `photo` wins over the sync-owned `psdImage` when both
          // are present (#2895) — same ?? chain team.repository.ts uses.
          imageUrl: m.photoUrl ?? m.psdImageUrl ?? undefined,
          email: m.email ?? undefined,
          phone: m.phone ?? undefined,
          href: psdId ? `/staf/${psdId}` : undefined,
        };
      }),
  };
};

const toStaffDetailVM = (
  row: NonNullable<STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT>,
): StaffDetailVM => {
  const psdId = row.psdId != null ? String(row.psdId).trim() : "";

  return {
    id: row._id,
    psdId,
    firstName: row.firstName ?? "",
    lastName: row.lastName ?? "",
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    bio: row.bio ?? undefined,
    // Editorial `photo` wins over the sync-owned `psdImage` when both are
    // present (#2895).
    imageUrl: row.photoUrl ?? row.psdImageUrl ?? undefined,
    href: psdId ? `/staf/${psdId}` : "",
    organigramPositions: (row.organigramPositions ?? []).map((p) => ({
      _id: p._id,
      title: p.title ?? "",
      ...(p.roleCode ? { roleCode: p.roleCode } : {}),
      ...(p.department ? { department: p.department } : {}),
    })),
    responsibilityPaths: (row.responsibilityPaths ?? []).map((r) => ({
      title: r.title ?? "",
      slug: r.slug ?? "",
      ...(r.category ? { category: r.category } : {}),
      ...(r.icon ? { icon: r.icon } : {}),
    })),
  };
};

// ─── Queries ─────────────────────────────────────────────────────────────────

/**
 * The organigram nodes with their members (#3995, ADR 0002): a plain query
 * function that requires `SanityService`.
 */
export const findOrgChartNodes = Effect.fn("findOrgChartNodes")(function* () {
  const sanity = yield* SanityService;
  const nodes = yield* sanity.query(
    ORGANIGRAM_NODES_QUERY,
    {},
    { revalidate: SANITY_LIST_REVALIDATE, tags: [SANITY_TAGS.staff] },
  );
  return nodes.map(toOrgChartNode);
});

/** One staff member by PSD id, or `null` (#3993): the subject of `/staf/<psdId>`. */
export const findStaffMemberByPsdId = Effect.fn("findStaffMemberByPsdId")(
  function* (psdId: string) {
    const sanity = yield* SanityService;
    const row = yield* sanity.query(STAFF_MEMBER_BY_PSD_ID_QUERY, { psdId });
    return row ? toStaffDetailVM(row) : null;
  },
);

/** The club's key contacts, one entry per member who has an email. */
export const findKeyContacts = Effect.fn("findKeyContacts")(function* () {
  const sanity = yield* SanityService;
  const rows = yield* sanity.query(
    KEY_CONTACTS_QUERY,
    { roleCodes: KEY_CONTACT_ROLE_CODES },
    // Tags only, no `revalidate` (#3483): a staff or organigram edit
    // refreshes `/club/contact`; the segment's `revalidate` stays the bound.
    { tags: [SANITY_TAGS.staff] },
  );
  return toKeyContactVMs(rows);
});

/**
 * Every staff member's PSD id and name that is not archived: the legacy
 * `/staff/<name-slug>` URLs resolve against it (#2227). The rows are not view
 * models, they feed `resolvePersonPsdId` (`lib/seo/legacy-redirect.ts`); the
 * `psdId` order (as text) makes the pick for a shared name the same every time
 * (#4109).
 */
export const STAFF_NAME_ROWS_QUERY = defineQuery(
  `*[_type == "staffMember" && defined(psdId) && psdId != "" && archived != true] | order(psdId asc) { psdId, firstName, lastName }`,
);

export const findStaffNameRows = Effect.fn("findStaffNameRows")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(
    STAFF_NAME_ROWS_QUERY,
    {},
    { revalidate: SANITY_LIST_REVALIDATE, tags: [SANITY_TAGS.staff] },
  );
});
