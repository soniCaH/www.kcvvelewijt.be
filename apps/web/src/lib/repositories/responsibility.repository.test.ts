import { describe, expect, it, vi } from "vitest";
import { Effect } from "effect";
import type { SanityReadError } from "../sanity/fetch-groq";
import type { RESPONSIBILITY_PATHS_QUERY_RESULT } from "../sanity/sanity.types";
import type { ResponsibilityPath } from "@/types/responsibility";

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
  ResponsibilityRepository,
  ResponsibilityRepositoryLive,
} from "./responsibility.repository";

const mockFetch = sanityClient.fetch as unknown as ReturnType<typeof vi.fn>;

const runWithRepo = <A>(
  effect: Effect.Effect<A, SanityReadError, ResponsibilityRepository>,
) => {
  return Effect.runPromise(
    Effect.provide(effect, ResponsibilityRepositoryLive),
  );
};

const runFindAll = () => {
  return runWithRepo(
    Effect.gen(function* () {
      const repo = yield* ResponsibilityRepository;
      return yield* repo.findAll();
    }),
  );
};

type PathRow = RESPONSIBILITY_PATHS_QUERY_RESULT[number];

const makeContact = (
  overrides: Partial<NonNullable<PathRow["primaryContact"]>> = {},
): NonNullable<PathRow["primaryContact"]> => {
  return {
    contactType: "position",
    teamRole: null,
    position: "Secretaris",
    roleCode: "SEC",
    members: [
      {
        id: "staffMember-1",
        name: "Jan Janssens",
        photoUrl: null,
        psdImageUrl: null,
        email: "jan@kcvv.be",
        phone: "+32 123 456 789",
      },
    ],
    nodeId: "organigramNode-secretaris",
    role: null,
    email: null,
    phone: null,
    department: null,
    ...overrides,
  };
};

const makePathRow = (overrides: Partial<PathRow> = {}): PathRow => {
  return {
    id: "blessure-melden",
    title: "Blessure melden",
    role: ["speler", "ouder"],
    question: "Hoe meld ik een blessure?",
    keywords: ["blessure", "dokter"],
    summary: "Neem contact op met de trainer",
    category: "medisch",
    icon: "medical",
    primaryContact: makeContact(),
    steps: [
      {
        description: "Contacteer de secretaris",
        link: "https://kcvv.be/hulp",
        contact: makeContact({
          position: "TVJO",
          roleCode: "TVJO",
          members: [
            {
              id: "staffMember-2",
              name: "Piet Pieters",
              photoUrl: null,
              psdImageUrl: null,
              email: "piet@kcvv.be",
              phone: null,
            },
          ],
          nodeId: "organigramNode-tvjo",
        }),
      },
      {
        description: "Neem contact op met het bestuur",
        link: null,
        contact: null,
      },
    ],
    relatedPaths: ["transfer-aanvragen", "verzekering"],
    ...overrides,
  };
};

describe("ResponsibilityRepository", () => {
  describe("findAll", () => {
    it("maps position contact with members to ResponsibilityPath", async () => {
      const row = makePathRow();
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();

      expect(paths).toHaveLength(1);
      const path = paths[0];

      expect(path).toEqual<ResponsibilityPath>({
        id: "blessure-melden",
        title: "Blessure melden",
        role: ["speler", "ouder"],
        question: "Hoe meld ik een blessure?",
        keywords: ["blessure", "dokter"],
        summary: "Neem contact op met de trainer",
        category: "medisch",
        icon: "medical",
        primaryContact: {
          contactType: "position",
          position: "Secretaris",
          roleCode: "SEC",
          members: [
            {
              id: "staffMember-1",
              name: "Jan Janssens",
              email: "jan@kcvv.be",
              phone: "+32 123 456 789",
            },
          ],
          nodeId: "organigramNode-secretaris",
        },
        steps: [
          {
            order: 1,
            description: "Contacteer de secretaris",
            link: "https://kcvv.be/hulp",
            contact: {
              contactType: "position",
              position: "TVJO",
              roleCode: "TVJO",
              members: [
                {
                  id: "staffMember-2",
                  name: "Piet Pieters",
                  email: "piet@kcvv.be",
                },
              ],
              nodeId: "organigramNode-tvjo",
            },
          },
          {
            order: 2,
            description: "Neem contact op met het bestuur",
          },
        ],
        relatedPaths: ["transfer-aanvragen", "verzekering"],
      });
    });

    it("carries a member's photo as imageUrl, editorial photo over PSD image, and none when absent", async () => {
      const member = (
        id: string,
        photoUrl: string | null,
        psdImageUrl: string | null,
      ) => ({
        id,
        name: id,
        photoUrl,
        psdImageUrl,
        email: null,
        phone: null,
      });
      mockFetch.mockResolvedValueOnce([
        makePathRow({
          primaryContact: makeContact({
            members: [
              member("both", "https://cdn/photo.webp", "https://cdn/psd.webp"),
              member("psd-only", null, "https://cdn/psd.webp"),
              member("none", null, null),
            ],
          }),
          steps: [],
        }),
      ]);

      const [path] = await runFindAll();
      const members =
        path.primaryContact.contactType === "position"
          ? path.primaryContact.members
          : undefined;

      expect(members?.[0].imageUrl).toBe("https://cdn/photo.webp");
      expect(members?.[1].imageUrl).toBe("https://cdn/psd.webp");
      expect(members?.[2]).not.toHaveProperty("imageUrl");
    });

    it("asks Sanity for non-archived members only, so members[0] matches the organigram card", async () => {
      mockFetch.mockResolvedValueOnce([]);

      await runFindAll();

      const query = mockFetch.mock.calls.at(-1)?.[0] as string;
      expect(query.match(/members\[@->archived != true\]->/g)).toHaveLength(2);
    });

    it("maps manual contact with inline fields", async () => {
      const row = makePathRow({
        primaryContact: makeContact({
          contactType: "manual",
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
          role: "Verzekering",
          email: "verzekering@kcvvelewijt.be",
          phone: null,
          department: "algemeen",
        }),
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const contact = paths[0].primaryContact;

      expect(contact).toEqual({
        contactType: "manual",
        role: "Verzekering",
        email: "verzekering@kcvvelewijt.be",
        department: "algemeen",
      });
    });

    it("maps team-role contact", async () => {
      const row = makePathRow({
        primaryContact: makeContact({
          contactType: "team-role",
          teamRole: "trainer",
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
        }),
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const contact = paths[0].primaryContact;

      expect(contact).toEqual({
        contactType: "team-role",
        teamRole: "trainer",
      });
    });

    it("degrades a team-role contact missing teamRole to a generic manual contact (Studio validation doesn't cover API writes)", async () => {
      const row = makePathRow({
        primaryContact: makeContact({
          contactType: "team-role",
          teamRole: null,
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
        }),
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const contact = paths[0].primaryContact;

      expect(contact).toEqual({
        contactType: "manual",
        role: "Contactpersoon van jouw ploeg",
      });
    });

    it("degrades a team-role contact with an out-of-schema teamRole to the same generic manual contact", async () => {
      const row = makePathRow({
        primaryContact: makeContact({
          contactType: "team-role",
          // A Content-API write can bypass the schema's `teamRole` enum
          // entirely — this cast simulates that (TypeScript would refuse
          // this literal against the generated `ContactRow` type otherwise).
          teamRole: "keeper" as unknown as "trainer" | "afgevaardigde",
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
        }),
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const contact = paths[0].primaryContact;

      expect(contact).toEqual({
        contactType: "manual",
        role: "Contactpersoon van jouw ploeg",
      });
    });

    it("degrades a contact with an out-of-schema contactType to a manual contact", async () => {
      const row = makePathRow({
        primaryContact: makeContact({
          // A Content-API write can bypass the schema's `contactType` enum
          // entirely — this cast simulates that (TypeScript would refuse
          // this literal against the generated `ContactRow` type otherwise).
          contactType: "bestuur" as unknown as
            "manual" | "position" | "team-role",
          teamRole: null,
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
          role: null,
          email: null,
          phone: null,
          department: null,
        }),
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const contact = paths[0].primaryContact;

      expect(contact).toEqual({ contactType: "manual" });
    });

    it("missing optional contact fields use fallback values", async () => {
      const row = makePathRow({
        icon: null,
        primaryContact: makeContact({
          contactType: null,
          position: null,
          roleCode: null,
          members: null,
          nodeId: null,
          teamRole: null,
          role: null,
          email: null,
          phone: null,
          department: null,
        }),
        steps: [
          {
            description: "Stap 1",
            link: null,
            contact: makeContact({
              contactType: null,
              position: null,
              roleCode: null,
              members: null,
              nodeId: null,
              teamRole: null,
              role: null,
              email: null,
              phone: null,
              department: null,
            }),
          },
        ],
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();
      const path = paths[0];

      expect(path.icon).toBeUndefined();
      expect(path.primaryContact).toEqual({ contactType: "manual" });
      expect(path.steps[0].contact).toEqual({ contactType: "manual" });
    });

    // The hub search lowercases the title (#3092); a null one must not crash it.
    it("maps a null title to an empty string", async () => {
      mockFetch.mockResolvedValueOnce([makePathRow({ title: null })]);
      const [path] = await runFindAll();
      expect(path.title).toBe("");
    });

    it("relatedPaths resolved to slugs", async () => {
      const row = makePathRow({
        relatedPaths: ["transfer-aanvragen", "verzekering"],
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();

      expect(paths[0].relatedPaths).toEqual([
        "transfer-aanvragen",
        "verzekering",
      ]);
    });

    it("step without contact omits contact field", async () => {
      const row = makePathRow({
        steps: [{ description: "Doe iets", link: null, contact: null }],
      });
      mockFetch.mockResolvedValueOnce([row]);

      const paths = await runFindAll();

      expect(paths[0].steps[0]).toEqual({
        order: 1,
        description: "Doe iets",
      });
      expect(paths[0].steps[0].contact).toBeUndefined();
      expect(paths[0].steps[0].link).toBeUndefined();
    });
  });
});
