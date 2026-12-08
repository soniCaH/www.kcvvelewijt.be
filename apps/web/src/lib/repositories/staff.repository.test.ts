import { describe, expect, it, vi } from "vitest";
import { Effect } from "effect";
import type { SanityReadError } from "../sanity/fetch-groq";
import type {
  ORGANIGRAM_NODES_QUERY_RESULT,
  STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT,
} from "../sanity/sanity.types";
import type { OrgChartNode } from "@/types/organigram";

// Mock the sanity client before importing the repository
// The client module builds the clients when the app runs (#3981).
const { sanityClient } = vi.hoisted(() => ({
  sanityClient: {
    fetch: vi.fn(),
  },
}));
vi.mock("../sanity/client", () => ({
  makeSanityClients: () => ({
    published: sanityClient,
    preview: sanityClient,
  }),
}));

import {
  StaffRepository,
  StaffRepositoryLive,
  toOrgChartNode,
  toKeyContactVMs,
  type StaffDetailVM,
  type KeyContactVM,
} from "./staff.repository";

const mockFetch = sanityClient.fetch as unknown as ReturnType<typeof vi.fn>;

const runWithRepo = <A>(
  effect: Effect.Effect<A, SanityReadError, StaffRepository>,
) => {
  return Effect.runPromise(Effect.provide(effect, StaffRepositoryLive));
};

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
        roleCode: "voorzitter",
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
        roleCode: "secretaris",
        members: [{ name: " Piet Pieters ", email: "piet@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].name).toBe("Piet Pieters");
  });

  it("uses role title as fallback when name is whitespace-only", () => {
    const rows = [
      {
        title: "Voorzitter",
        roleCode: "voorzitter",
        members: [{ name: "  ", email: "voorzitter@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].name).toBe("Voorzitter");
  });

  it("null title defaults to empty string for role", () => {
    const rows = [
      {
        title: null as unknown as string,
        roleCode: "voorzitter",
        members: [{ name: "Jan", email: "jan@kcvv.be" }],
      },
    ];
    expect(toKeyContactVMs(rows)[0].role).toBe("");
  });
});

describe("StaffRepository", () => {
  describe("findAll", () => {
    it("prepends CLUB_ROOT_NODE and maps all OrgChartNode fields", async () => {
      const row = makeNodeRow();
      mockFetch.mockResolvedValueOnce([row]);

      const nodes = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findAll();
        }),
      );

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
    });

    it("returns no synthetic club root, so nothing downstream has to filter it", async () => {
      mockFetch.mockResolvedValueOnce([makeNodeRow({ _id: "only" })]);

      const nodes = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findAll();
        }),
      );

      expect(nodes.map((n) => n.id)).toEqual(["only"]);
    });

    it("parentId null defaults to 'club'", async () => {
      mockFetch.mockResolvedValueOnce([makeNodeRow({ parentId: null })]);

      const nodes = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findAll();
        }),
      );

      expect(nodes[0].parentId).toBe("club");
    });

    it("parentId set when parent node exists", async () => {
      mockFetch.mockResolvedValueOnce([
        makeNodeRow({ _id: "parent-1", parentId: null }),
        makeNodeRow({ _id: "child-1", parentId: "parent-1" }),
      ]);

      const nodes = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findAll();
        }),
      );

      const child = nodes.find((n) => n.id === "child-1");
      expect(child?.parentId).toBe("parent-1");
    });
  });

  describe("findByPsdId", () => {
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

    it("maps all StaffDetailVM fields from GROQ result", async () => {
      mockFetch.mockResolvedValueOnce(makeDetailRow());

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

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
    });

    it("returns null when Sanity returns null", async () => {
      mockFetch.mockResolvedValueOnce(null);

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("unknown");
        }),
      );

      expect(member).toBeNull();
    });

    it("maps organigram positions to VM", async () => {
      mockFetch.mockResolvedValueOnce(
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

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.organigramPositions).toEqual([
        {
          _id: "org-1",
          title: "Voorzitter",
          roleCode: "VZ",
          department: "hoofdbestuur",
        },
        { _id: "org-2", title: "Sportief Verantwoordelijke" },
      ]);
    });

    it("maps responsibility paths to VM", async () => {
      mockFetch.mockResolvedValueOnce(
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

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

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
    });

    it("empty organigram positions and responsibility paths become empty arrays", async () => {
      mockFetch.mockResolvedValueOnce(makeDetailRow());

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.organigramPositions).toEqual([]);
      expect(member?.responsibilityPaths).toEqual([]);
    });

    it("null organigram positions and responsibility paths from Sanity become empty arrays", async () => {
      mockFetch.mockResolvedValueOnce(
        makeDetailRow({
          organigramPositions: null as unknown as [],
          responsibilityPaths: null as unknown as [],
        }),
      );

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.organigramPositions).toEqual([]);
      expect(member?.responsibilityPaths).toEqual([]);
    });

    it("null optional fields become undefined", async () => {
      mockFetch.mockResolvedValueOnce(
        makeDetailRow({
          email: null,
          phone: null,
          photoUrl: null,
          bio: null,
        }),
      );

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.email).toBeUndefined();
      expect(member?.phone).toBeUndefined();
      expect(member?.imageUrl).toBeUndefined();
      expect(member?.bio).toBeUndefined();
    });

    // ─── Sync-owned staff portrait (#2895) ────────────────────────────────

    it("falls back to the sync-owned psdImage when the editorial photo is absent", async () => {
      mockFetch.mockResolvedValueOnce(
        makeDetailRow({
          photoUrl: null,
          psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
        }),
      );

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.imageUrl).toBe("https://cdn.sanity.io/psd-staff.webp");
    });

    it("prefers the editorial photo over the sync-owned psdImage when both are present", async () => {
      mockFetch.mockResolvedValueOnce(
        makeDetailRow({
          photoUrl: "https://cdn.sanity.io/editorial.webp",
          psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
        }),
      );

      const member = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findByPsdId("psd-42");
        }),
      );

      expect(member?.imageUrl).toBe("https://cdn.sanity.io/editorial.webp");
    });
  });

  describe("findKeyContacts", () => {
    // A staff or organigram edit must refresh `/club/contact`. Tags only: no
    // `revalidate`, so the read keeps inheriting its segment's (#3483).
    it("tags the read with staff and sets no revalidate", async () => {
      mockFetch.mockResolvedValueOnce([]);

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findKeyContacts();
        }),
      );

      const options = mockFetch.mock.calls.at(-1)![2];
      expect(options.next.tags).toEqual(["staff"]);
      expect(options.next.revalidate).toBeUndefined();
    });

    it("returns key contacts with role, name, and email", async () => {
      mockFetch.mockResolvedValueOnce([
        {
          title: "Voorzitter",
          roleCode: "voorzitter",
          members: [{ name: "Jan Janssens", email: "jan@kcvv.be" }],
        },
        {
          title: "Secretaris",
          roleCode: "secretaris",
          members: [{ name: "Piet Pieters", email: "piet@kcvv.be" }],
        },
      ]);

      const contacts = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findKeyContacts();
        }),
      );

      expect(contacts).toEqual<KeyContactVM[]>([
        { role: "Voorzitter", name: "Jan Janssens", email: "jan@kcvv.be" },
        { role: "Secretaris", name: "Piet Pieters", email: "piet@kcvv.be" },
      ]);
    });

    it("flattens multiple members per node into separate contacts", async () => {
      mockFetch.mockResolvedValueOnce([
        {
          title: "Jeugdcoördinator",
          roleCode: "jeugdcoordinator",
          members: [
            { name: "An Anssens", email: "an@kcvv.be" },
            { name: "Bea Boons", email: "bea@kcvv.be" },
          ],
        },
      ]);

      const contacts = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findKeyContacts();
        }),
      );

      expect(contacts).toHaveLength(2);
      expect(contacts[0].name).toBe("An Anssens");
      expect(contacts[1].name).toBe("Bea Boons");
    });

    it("returns empty array when no key contacts exist", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const contacts = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* StaffRepository;
          return yield* repo.findKeyContacts();
        }),
      );

      expect(contacts).toEqual([]);
    });
  });
});
