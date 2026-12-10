/**
 * The staff queries over `SanityService.layerTest` (#3993): the rows are typed
 * by Sanity typegen, and `fetched` records what each query sends (its params
 * and cache options) and answers it.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import {
  SanityService,
  type GroqCacheOptions,
  type SanityReadError,
} from "../../sanity/sanity-service";
import type {
  KEY_CONTACTS_QUERY_RESULT,
  ORGANIGRAM_NODES_QUERY_RESULT,
  STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT,
} from "../../sanity/sanity.types";
import { schemaTypes } from "@kcvv/sanity-schemas";
import type { OrgChartNode } from "@/types/organigram";
import {
  KEY_CONTACT_ROLE_CODES,
  KEY_CONTACTS_QUERY,
  ORGANIGRAM_NODES_QUERY,
  STAFF_MEMBER_BY_PSD_ID_QUERY,
  STAFF_NAME_ROWS_QUERY,
  findKeyContacts,
  findOrgChartNodes,
  findStaffMemberByPsdId,
  findStaffNameRows,
  toOrgChartNode,
  toKeyContactVMs,
  type StaffDetailVM,
  type KeyContactVM,
} from "../staff.repository";

const fetched =
  vi.fn<
    (
      query: string,
      params: Record<string, unknown>,
      cache: GroqCacheOptions | undefined,
    ) => unknown
  >();

const answer =
  <Q extends string>(query: Q) =>
  (params: Record<string, unknown>, cache: GroqCacheOptions | undefined) =>
    Effect.succeed(fetched(query, params, cache) as never);

const layer = SanityService.layerTest({
  [ORGANIGRAM_NODES_QUERY]: answer(ORGANIGRAM_NODES_QUERY),
  [STAFF_MEMBER_BY_PSD_ID_QUERY]: answer(STAFF_MEMBER_BY_PSD_ID_QUERY),
  [KEY_CONTACTS_QUERY]: answer(KEY_CONTACTS_QUERY),
  [STAFF_NAME_ROWS_QUERY]: answer(STAFF_NAME_ROWS_QUERY),
});

const run = <A>(effect: Effect.Effect<A, SanityReadError, SanityService>) =>
  Effect.provide(effect, layer);

type NodeRow = ORGANIGRAM_NODES_QUERY_RESULT[number];

const makeNodeRow = (overrides: Partial<NodeRow> = {}): NodeRow => {
  return {
    _id: "node-1",
    title: "Voorzitter",
    description: "Algemene leiding",
    roleCode: "VZ",
    pillar: "bestuur",
    department: "hoofdbestuur",
    parentId: null,
    members: [
      {
        id: "staff-1",
        name: "Jan Janssens",
        photoUrl: "https://cdn.sanity.io/photo.webp",
        psdImageUrl: null,
        email: "jan@kcvv.be",
        phone: "+32 123 456 789",
        psdId: "42",
      },
    ],
    ...overrides,
  };
};

describe("toOrgChartNode", () => {
  it("maps all OrgChartNode fields from an organigramNode row", () => {
    const row = makeNodeRow();
    const result = toOrgChartNode(row);

    expect(result).toEqual<OrgChartNode>({
      id: "node-1",
      title: "Voorzitter",
      description: "Algemene leiding",
      roleCode: "VZ",
      pillar: "bestuur",
      department: "hoofdbestuur",
      parentId: "club",
      members: [
        {
          id: "staff-1",
          name: "Jan Janssens",
          imageUrl: "https://cdn.sanity.io/photo.webp",
          email: "jan@kcvv.be",
          phone: "+32 123 456 789",
          href: "/staf/42",
        },
      ],
    });
  });

  it("leaves pillar undefined when the editor has not chosen one", () => {
    expect(
      toOrgChartNode(makeNodeRow({ pillar: null })).pillar,
    ).toBeUndefined();
  });

  it("drops a pillar value the clubboek does not know instead of inventing a group", () => {
    expect(
      toOrgChartNode(makeNodeRow({ pillar: "kantine" as never })).pillar,
    ).toBeUndefined();
  });

  it("null parentId defaults to 'club'", () => {
    const result = toOrgChartNode(makeNodeRow({ parentId: null }));
    expect(result.parentId).toBe("club");
  });

  it("explicit parentId is preserved", () => {
    const result = toOrgChartNode(makeNodeRow({ parentId: "parent-node-1" }));
    expect(result.parentId).toBe("parent-node-1");
  });

  it("null optional node fields become undefined", () => {
    const result = toOrgChartNode(
      makeNodeRow({ roleCode: null, description: null, department: null }),
    );
    expect(result.roleCode).toBeUndefined();
    expect(result.description).toBeUndefined();
    expect(result.department).toBeUndefined();
  });

  it("null members array becomes empty array", () => {
    const result = toOrgChartNode(makeNodeRow({ members: null }));
    expect(result.members).toEqual([]);
  });

  it("null optional member fields become undefined", () => {
    const result = toOrgChartNode(
      makeNodeRow({
        members: [
          {
            id: "staff-1",
            name: "Jan Janssens",
            photoUrl: null,
            psdImageUrl: null,
            email: null,
            phone: null,
            psdId: null,
          },
        ],
      }),
    );
    const member = result.members[0];
    expect(member.imageUrl).toBeUndefined();
    expect(member.email).toBeUndefined();
    expect(member.phone).toBeUndefined();
    expect(member.href).toBeUndefined();
  });

  it("numeric psdId is coerced to string for href", () => {
    const result = toOrgChartNode(
      makeNodeRow({
        members: [
          {
            id: "staff-1",
            name: "Jan Janssens",
            photoUrl: null,
            psdImageUrl: null,
            email: null,
            phone: null,
            psdId: 42 as unknown as string,
          },
        ],
      }),
    );
    expect(result.members[0].href).toBe("/staf/42");
  });

  it("whitespace-only name collapses to undefined and psdId is trimmed in href", () => {
    const result = toOrgChartNode(
      makeNodeRow({
        members: [
          {
            id: "staff-1",
            name: " ",
            photoUrl: null,
            psdImageUrl: null,
            email: null,
            phone: null,
            psdId: " 42 ",
          },
        ],
      }),
    );
    const member = result.members[0];
    expect(member.name).toBeUndefined();
    expect(member.href).toBe("/staf/42");
  });

  // ─── Sync-owned staff portrait (#2895) ──────────────────────────────────

  it("falls back to the sync-owned psdImage when the editorial photo is absent", () => {
    const result = toOrgChartNode(
      makeNodeRow({
        members: [
          {
            id: "staff-1",
            name: "Jan Janssens",
            photoUrl: null,
            psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
            email: null,
            phone: null,
            psdId: "42",
          },
        ],
      }),
    );
    expect(result.members[0].imageUrl).toBe(
      "https://cdn.sanity.io/psd-staff.webp",
    );
  });

  it("prefers the editorial photo over the sync-owned psdImage when both are present", () => {
    const result = toOrgChartNode(
      makeNodeRow({
        members: [
          {
            id: "staff-1",
            name: "Jan Janssens",
            photoUrl: "https://cdn.sanity.io/editorial.webp",
            psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
            email: null,
            phone: null,
            psdId: "42",
          },
        ],
      }),
    );
    expect(result.members[0].imageUrl).toBe(
      "https://cdn.sanity.io/editorial.webp",
    );
  });
});

describe("toKeyContactVMs", () => {
  it("maps a node row to KeyContactVM entries", () => {
    const rows = [
      {
        title: "Voorzitter",
        roleCode: "VZ",
        members: [{ name: "Jan Janssens", email: "jan@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)).toEqual<KeyContactVM[]>([
      { role: "Voorzitter", name: "Jan Janssens", email: "jan@kcvv.be" },
    ]);
  });

  it("trims whitespace from member names", () => {
    const rows = [
      {
        title: "Secretaris",
        roleCode: "SEC",
        members: [{ name: " Piet Pieters ", email: "piet@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].name).toBe("Piet Pieters");
  });

  it("uses role title as fallback when name is whitespace-only", () => {
    const rows = [
      {
        title: "Voorzitter",
        roleCode: "VZ",
        members: [{ name: "  ", email: "voorzitter@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].name).toBe("Voorzitter");
  });

  it("drops a member without an email and keeps the others of the node", () => {
    const rows: KEY_CONTACTS_QUERY_RESULT = [
      {
        title: "Secretaris",
        roleCode: "SEC",
        members: [
          { name: "Piet Pieters", email: null },
          { name: "An Anssens", email: "an@kcvv.be" },
        ],
      },
    ];
    expect(toKeyContactVMs(rows)).toEqual<KeyContactVM[]>([
      { role: "Secretaris", name: "An Anssens", email: "an@kcvv.be" },
    ]);
  });

  it("null title defaults to empty string for role", () => {
    const rows = [
      {
        title: null as unknown as string,
        roleCode: "VZ",
        members: [{ name: "Jan", email: "jan@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].role).toBe("");
  });
});

describe("staff.repository", () => {
  describe("findOrgChartNodes", () => {
    it.effect(
      "maps a node row to an OrgChartNode, and adds no club root of its own",
      () =>
        Effect.gen(function* () {
          const row = makeNodeRow();
          fetched.mockReturnValueOnce([row]);

          const nodes = yield* run(findOrgChartNodes());

          // Only the boxes: the synthetic club root is not the repository's to return.
          expect(nodes).toHaveLength(1);

          expect(nodes[0]).toEqual<OrgChartNode>({
            id: "node-1",
            title: "Voorzitter",
            description: "Algemene leiding",
            roleCode: "VZ",
            pillar: "bestuur",
            department: "hoofdbestuur",
            parentId: "club",
            members: [
              {
                id: "staff-1",
                name: "Jan Janssens",
                imageUrl: "https://cdn.sanity.io/photo.webp",
                email: "jan@kcvv.be",
                phone: "+32 123 456 789",
                href: "/staf/42",
              },
            ],
          });
        }),
    );

    it.effect(
      "returns no synthetic club root, so nothing downstream has to filter it",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce([makeNodeRow({ _id: "only" })]);

          const nodes = yield* run(findOrgChartNodes());

          expect(nodes.map((n) => n.id)).toEqual(["only"]);
        }),
    );

    it.effect("parentId null defaults to 'club'", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([makeNodeRow({ parentId: null })]);

        const nodes = yield* run(findOrgChartNodes());

        expect(nodes[0].parentId).toBe("club");
      }),
    );

    it.effect("parentId set when parent node exists", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          makeNodeRow({ _id: "parent-1", parentId: null }),
          makeNodeRow({ _id: "child-1", parentId: "parent-1" }),
        ]);

        const nodes = yield* run(findOrgChartNodes());

        const child = nodes.find((n) => n.id === "child-1");
        expect(child?.parentId).toBe("parent-1");
      }),
    );
  });

  describe("findStaffMemberByPsdId", () => {
    type DetailRow = NonNullable<STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT>;

    const makeDetailRow = (overrides: Partial<DetailRow> = {}): DetailRow => {
      return {
        _id: "staff-1",
        psdId: "psd-42",
        firstName: "Jan",
        lastName: "Janssens",
        email: "jan@kcvv.be",
        phone: "+32 123 456 789",
        bio: null,
        photoUrl: "https://cdn.sanity.io/photo.webp",
        psdImageUrl: null,
        organigramPositions: [],
        responsibilityPaths: [],
        ...overrides,
      };
    };

    it.effect("maps all StaffDetailVM fields from GROQ result", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(makeDetailRow());

        const member = yield* run(findStaffMemberByPsdId("psd-42"));

        expect(member).toEqual<StaffDetailVM>({
          id: "staff-1",
          psdId: "psd-42",
          firstName: "Jan",
          lastName: "Janssens",
          email: "jan@kcvv.be",
          phone: "+32 123 456 789",
          bio: undefined,
          imageUrl: "https://cdn.sanity.io/photo.webp",
          href: "/staf/psd-42",
          organigramPositions: [],
          responsibilityPaths: [],
        });
      }),
    );

    it.effect("returns null when Sanity returns null", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(null);

        const member = yield* run(findStaffMemberByPsdId("unknown"));

        expect(member).toBeNull();
      }),
    );

    it.effect("asks for the member by psdId, untagged", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(null);

        yield* run(findStaffMemberByPsdId("10049"));

        expect(fetched).toHaveBeenLastCalledWith(
          STAFF_MEMBER_BY_PSD_ID_QUERY,
          { psdId: "10049" },
          undefined,
        );
      }),
    );

    it.effect("maps organigram positions to VM", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(
          makeDetailRow({
            organigramPositions: [
              {
                _id: "org-1",
                title: "Voorzitter",
                roleCode: "VZ",
                department: "hoofdbestuur",
              },
              {
                _id: "org-2",
                title: "Sportief Verantwoordelijke",
                roleCode: null,
                department: null,
              },
            ],
          }),
        );

        const member = yield* run(findStaffMemberByPsdId("psd-42"));

        expect(member?.organigramPositions).toEqual([
          {
            _id: "org-1",
            title: "Voorzitter",
            roleCode: "VZ",
            department: "hoofdbestuur",
          },
          { _id: "org-2", title: "Sportief Verantwoordelijke" },
        ]);
      }),
    );

    it.effect("maps responsibility paths to VM", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(
          makeDetailRow({
            responsibilityPaths: [
              {
                title: "Blessure melden",
                slug: "blessure-melden",
                category: "medisch",
                icon: "activity",
              },
              {
                title: "Lidgeld betalen",
                slug: "lidgeld-betalen",
                category: "administratief",
                icon: null,
              },
            ],
          }),
        );

        const member = yield* run(findStaffMemberByPsdId("psd-42"));

        expect(member?.responsibilityPaths).toEqual([
          {
            title: "Blessure melden",
            slug: "blessure-melden",
            category: "medisch",
            icon: "activity",
          },
          {
            title: "Lidgeld betalen",
            slug: "lidgeld-betalen",
            category: "administratief",
          },
        ]);
      }),
    );

    it.effect(
      "empty organigram positions and responsibility paths become empty arrays",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce(makeDetailRow());

          const member = yield* run(findStaffMemberByPsdId("psd-42"));

          expect(member?.organigramPositions).toEqual([]);
          expect(member?.responsibilityPaths).toEqual([]);
        }),
    );

    it.effect(
      "null organigram positions and responsibility paths from Sanity become empty arrays",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce(
            makeDetailRow({
              organigramPositions: null as unknown as [],
              responsibilityPaths: null as unknown as [],
            }),
          );

          const member = yield* run(findStaffMemberByPsdId("psd-42"));

          expect(member?.organigramPositions).toEqual([]);
          expect(member?.responsibilityPaths).toEqual([]);
        }),
    );

    it.effect("null optional fields become undefined", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce(
          makeDetailRow({
            email: null,
            phone: null,
            photoUrl: null,
            bio: null,
          }),
        );

        const member = yield* run(findStaffMemberByPsdId("psd-42"));

        expect(member?.email).toBeUndefined();
        expect(member?.phone).toBeUndefined();
        expect(member?.imageUrl).toBeUndefined();
        expect(member?.bio).toBeUndefined();
      }),
    );

    // ─── Sync-owned staff portrait (#2895) ────────────────────────────────

    it.effect(
      "falls back to the sync-owned psdImage when the editorial photo is absent",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce(
            makeDetailRow({
              photoUrl: null,
              psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
            }),
          );

          const member = yield* run(findStaffMemberByPsdId("psd-42"));

          expect(member?.imageUrl).toBe("https://cdn.sanity.io/psd-staff.webp");
        }),
    );

    it.effect(
      "prefers the editorial photo over the sync-owned psdImage when both are present",
      () =>
        Effect.gen(function* () {
          fetched.mockReturnValueOnce(
            makeDetailRow({
              photoUrl: "https://cdn.sanity.io/editorial.webp",
              psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
            }),
          );

          const member = yield* run(findStaffMemberByPsdId("psd-42"));

          expect(member?.imageUrl).toBe("https://cdn.sanity.io/editorial.webp");
        }),
    );
  });

  describe("findKeyContacts", () => {
    // A staff or organigram edit must refresh `/club/contact`. Tags only: no
    // `revalidate`, so the read keeps inheriting its segment's (#3483).
    it.effect("tags the read with staff and sets no revalidate", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([]);

        yield* run(findKeyContacts());

        const options = fetched.mock.calls.at(-1)![2];
        expect(options?.tags).toEqual(["staff"]);
        expect(options?.revalidate).toBeUndefined();
      }),
    );

    // An organigram node's `roleCode` is an upper-case badge, and GROQ `in` is
    // case-sensitive (#4110): the read asks for these codes, spelled so.
    it.effect("asks for the decided role codes", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([]);

        yield* run(findKeyContacts());

        expect(fetched.mock.calls.at(-1)![1]).toEqual({
          roleCodes: ["VZ", "SEC", "GC", "JVZ", "TVJO"],
        });
      }),
    );

    it.effect("returns key contacts with role, name, and email", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          {
            title: "Voorzitter",
            roleCode: "VZ",
            members: [{ name: "Jan Janssens", email: "jan@kcvv.be" }],
          },
          {
            title: "Secretaris",
            roleCode: "SEC",
            members: [{ name: "Piet Pieters", email: "piet@kcvv.be" }],
          },
        ]);

        const contacts = yield* run(findKeyContacts());

        expect(contacts).toEqual<KeyContactVM[]>([
          { role: "Voorzitter", name: "Jan Janssens", email: "jan@kcvv.be" },
          { role: "Secretaris", name: "Piet Pieters", email: "piet@kcvv.be" },
        ]);
      }),
    );

    it.effect("flattens multiple members per node into separate contacts", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([
          {
            title: "Jeugdvoorzitter",
            roleCode: "JVZ",
            members: [
              { name: "An Anssens", email: "an@kcvv.be" },
              { name: "Bea Boons", email: "bea@kcvv.be" },
            ],
          },
        ]);

        const contacts = yield* run(findKeyContacts());

        expect(contacts).toHaveLength(2);
        expect(contacts[0].name).toBe("An Anssens");
        expect(contacts[1].name).toBe("Bea Boons");
      }),
    );

    it.effect("returns empty array when no key contacts exist", () =>
      Effect.gen(function* () {
        fetched.mockReturnValueOnce([]);

        const contacts = yield* run(findKeyContacts());

        expect(contacts).toEqual([]);
      }),
    );
  });

  describe("findStaffNameRows", () => {
    it.effect("returns the rows as the query projects them, tagged staff", () =>
      Effect.gen(function* () {
        const rows = [{ psdId: "42", firstName: "Jan", lastName: "Janssens" }];
        fetched.mockReturnValueOnce(rows);

        expect(yield* run(findStaffNameRows())).toEqual(rows);
        expect(fetched).toHaveBeenLastCalledWith(
          STAFF_NAME_ROWS_QUERY,
          {},
          { revalidate: 60 * 60 * 24, tags: ["staff"] },
        );
      }),
    );

    it("leaves archived staff out and orders by psdId as text (#4109)", () => {
      expect(STAFF_NAME_ROWS_QUERY).toBe(
        '*[_type == "staffMember" && defined(psdId) && psdId != "" && archived != true] | order(psdId asc) { psdId, firstName, lastName }',
      );
    });
  });
});

describe("KEY_CONTACT_ROLE_CODES", () => {
  // The schema's `roleCode` limit, read by running its validation against a
  // recording rule: no codes the schema could never store (#4110).
  const roleCodeMax = (): number => {
    const field = (
      schemaTypes as unknown as {
        name: string;
        fields?: {
          name: string;
          validation?: (rule: unknown) => unknown;
        }[];
      }[]
    )
      .find((t) => t.name === "organigramNode")
      ?.fields?.find((f) => f.name === "roleCode");
    const seen: number[] = [];
    // Any chained call (`.warning()`, `.regex()`, ...) answers with the rule itself.
    const rule: unknown = new Proxy(
      {},
      {
        get: (_target, method) =>
          method === "max" ? (n: number) => (seen.push(n), rule) : () => rule,
      },
    );
    field?.validation?.(rule);
    expect(seen).toHaveLength(1);
    return seen[0];
  };

  it("holds no code longer than the schema's roleCode limit", () => {
    const max = roleCodeMax();
    expect(KEY_CONTACT_ROLE_CODES.filter((c) => c.length > max)).toEqual([]);
  });

  it("holds upper-case codes only", () => {
    // Upper case is a content convention the schema does not enforce, and GROQ
    // `in` is case-sensitive (#4110).
    expect(KEY_CONTACT_ROLE_CODES.filter((c) => c !== c.toUpperCase())).toEqual(
      [],
    );
  });
});
