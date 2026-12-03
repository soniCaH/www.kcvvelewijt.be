import { describe, it, expect } from "vitest";
import type { PortableTextBlock } from "@portabletext/react";
import {
  buildAboutFromSubject,
  buildEventJsonLdInput,
  type ArticleForSeo,
} from "./article-jsonld";

const SHARE_URL = "https://www.kcvvelewijt.be/nieuws/x";

const baseArticle: ArticleForSeo = { title: "Default title" };

describe("buildAboutFromSubject", () => {
  it("returns undefined for non-interview articles", () => {
    const result = buildAboutFromSubject({
      ...baseArticle,
      articleType: "event",
      subjects: [
        {
          kind: "player",
          playerRef: { firstName: "Jan", lastName: "Janssen" },
        },
      ],
    });
    expect(result).toBeUndefined();
  });

  it("returns undefined when subject is null", () => {
    expect(
      buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: null,
      }),
    ).toBeUndefined();
  });

  it("returns undefined when subject.kind is null", () => {
    expect(
      buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [{ kind: null }],
      }),
    ).toBeUndefined();
  });

  describe("player", () => {
    it("builds Person with psdId URL, position, and transparentImage", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "player",
            playerRef: {
              firstName: "Jan",
              lastName: "Janssen",
              psdId: "123",
              position: "Keeper",
              transparentImageUrl: "https://cdn/jan-transparent.webp",
              psdImageUrl: "https://cdn/jan-psd.webp",
            },
          },
        ],
      });
      expect(result).toEqual({
        name: "Jan Janssen",
        url: "https://www.kcvvelewijt.be/spelers/123",
        image: "https://cdn/jan-transparent.webp",
        jobTitle: "Keeper",
      });
    });

    it("falls back to psdImage when transparentImage is absent", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "player",
            playerRef: {
              firstName: "A",
              lastName: "B",
              psdImageUrl: "https://cdn/b.webp",
            },
          },
        ],
      });
      expect(result?.image).toBe("https://cdn/b.webp");
    });

    it("omits url when psdId is absent", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "player",
            playerRef: { firstName: "A", lastName: "B" },
          },
        ],
      });
      expect(result?.name).toBe("A B");
      expect(result?.url).toBeUndefined();
    });

    it("returns undefined when playerRef is null (player deleted)", () => {
      expect(
        buildAboutFromSubject({
          ...baseArticle,
          articleType: "interview",
          subjects: [{ kind: "player", playerRef: null }],
        }),
      ).toBeUndefined();
    });

    it("returns undefined when name cannot be derived", () => {
      expect(
        buildAboutFromSubject({
          ...baseArticle,
          articleType: "interview",
          subjects: [
            {
              kind: "player",
              playerRef: { firstName: null, lastName: null },
            },
          ],
        }),
      ).toBeUndefined();
    });
  });

  describe("staff", () => {
    it("builds Person without url for staff subjects", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "staff",
            staffRef: {
              firstName: "Piet",
              lastName: "Pieters",
              functionTitle: "Jeugdcoördinator",
              photoUrl: "https://cdn/piet.webp",
            },
          },
        ],
      });
      expect(result).toEqual({
        name: "Piet Pieters",
        image: "https://cdn/piet.webp",
        jobTitle: "Jeugdcoördinator",
      });
      expect(result).not.toHaveProperty("url");
    });

    it("returns undefined when staffRef is null", () => {
      expect(
        buildAboutFromSubject({
          ...baseArticle,
          articleType: "interview",
          subjects: [{ kind: "staff", staffRef: null }],
        }),
      ).toBeUndefined();
    });

    it("falls back to the sync-owned psdImage when the editorial photo is absent (#2895)", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "staff",
            staffRef: {
              firstName: "Piet",
              lastName: "Pieters",
              functionTitle: "Jeugdcoördinator",
              photoUrl: null,
              psdImageUrl: "https://cdn/psd-piet.webp",
            },
          },
        ],
      });
      expect(result?.image).toBe("https://cdn/psd-piet.webp");
    });

    it("prefers the editorial photo over the sync-owned psdImage when both are present (#2895)", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "staff",
            staffRef: {
              firstName: "Piet",
              lastName: "Pieters",
              functionTitle: "Jeugdcoördinator",
              photoUrl: "https://cdn/piet.webp",
              psdImageUrl: "https://cdn/psd-piet.webp",
            },
          },
        ],
      });
      expect(result?.image).toBe("https://cdn/piet.webp");
    });
  });

  describe("custom", () => {
    it("builds Person from customName + customRole + customPhotoUrl", () => {
      const result = buildAboutFromSubject({
        ...baseArticle,
        articleType: "interview",
        subjects: [
          {
            kind: "custom",
            customName: "Ann Externe",
            customRole: "Gastspreker",
            customPhotoUrl: "https://cdn/ann.webp",
          },
        ],
      });
      expect(result).toEqual({
        name: "Ann Externe",
        image: "https://cdn/ann.webp",
        jobTitle: "Gastspreker",
      });
    });

    it("returns undefined when customName is empty after trim", () => {
      expect(
        buildAboutFromSubject({
          ...baseArticle,
          articleType: "interview",
          subjects: [{ kind: "custom", customName: "   " }],
        }),
      ).toBeUndefined();
    });
  });

  it("returns undefined for unknown subject.kind (prevents silent fallthrough)", () => {
    const result = buildAboutFromSubject({
      ...baseArticle,
      articleType: "interview",
      // Cast past the union to simulate a future kind we haven't added yet.
      subjects: [{ kind: "team" as unknown as "custom" }],
    });
    expect(result).toBeUndefined();
  });
});

describe("buildEventJsonLdInput", () => {
  const eventFact = (
    overrides: Partial<{
      title: string;
      date: string;
      endDate: string;
      startTime: string;
      endTime: string;
      location: string;
      address: string;
    }>,
  ): PortableTextBlock & { _type: "eventFact" } =>
    ({
      _type: "eventFact",
      _key: "evt-1",
      // An Event without a place is never emitted, so every fixture has one
      // unless the test overrides it (#3910).
      location: "Sportpark Elewijt",
      ...overrides,
    }) as unknown as PortableTextBlock & { _type: "eventFact" };

  it("returns undefined for non-event articles", () => {
    expect(
      buildEventJsonLdInput(
        {
          ...baseArticle,
          articleType: "announcement",
          body: [eventFact({ date: "2026-04-27" })],
        },
        SHARE_URL,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when body is null", () => {
    expect(
      buildEventJsonLdInput(
        { ...baseArticle, articleType: "event", body: null },
        SHARE_URL,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when no eventFact block in body", () => {
    expect(
      buildEventJsonLdInput(
        {
          ...baseArticle,
          articleType: "event",
          body: [{ _type: "block", _key: "1" } as PortableTextBlock],
        },
        SHARE_URL,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when eventFact has no date", () => {
    expect(
      buildEventJsonLdInput(
        {
          ...baseArticle,
          articleType: "event",
          body: [eventFact({ title: "X" })],
        },
        SHARE_URL,
      ),
    ).toBeUndefined();
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["whitespace-only", "   "],
  ])(
    "returns undefined when the eventFact location is %s",
    (_label, location) => {
      expect(
        buildEventJsonLdInput(
          {
            ...baseArticle,
            articleType: "event",
            body: [eventFact({ date: "2026-04-27", location })],
          },
          SHARE_URL,
        ),
      ).toBeUndefined();
    },
  );

  it("builds minimal input for date-only event", () => {
    const result = buildEventJsonLdInput(
      {
        title: "Article Title",
        articleType: "event",
        body: [eventFact({ date: "2026-04-27", location: "Kantine KCVV" })],
      },
      SHARE_URL,
    );
    expect(result).toEqual({
      name: "Article Title",
      startDate: "2026-04-27",
      endDate: undefined,
      location: "Kantine KCVV",
      address: undefined,
      url: SHARE_URL,
      image: undefined,
    });
  });

  it("stamps a summer startTime with the +02:00 Brussels offset", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "2026-04-27", startTime: "10:00" })],
      },
      SHARE_URL,
    );
    expect(result?.startDate).toBe("2026-04-27T10:00:00.000+02:00");
  });

  it("stamps a winter startTime with the +01:00 Brussels offset", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "2026-01-17", startTime: "10:00" })],
      },
      SHARE_URL,
    );
    expect(result?.startDate).toBe("2026-01-17T10:00:00.000+01:00");
  });

  it("falls back to the date-only value when startTime is malformed", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "2026-04-27", startTime: "25:99" })],
      },
      SHARE_URL,
    );
    expect(result?.startDate).toBe("2026-04-27");
  });

  it("keeps the raw date when the date itself is unparseable", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "not-a-date", startTime: "10:00" })],
      },
      SHARE_URL,
    );
    expect(result?.startDate).toBe("not-a-date");
  });

  it("omits endDate when neither endDate nor endTime is set", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "2026-04-27", startTime: "10:00" })],
      },
      SHARE_URL,
    );
    expect(result?.endDate).toBeUndefined();
  });

  it("combines endDate + endTime when both are set", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [
          eventFact({
            date: "2026-04-27",
            startTime: "10:00",
            endDate: "2026-04-29",
            endTime: "17:00",
          }),
        ],
      },
      SHARE_URL,
    );
    expect(result?.endDate).toBe("2026-04-29T17:00:00.000+02:00");
  });

  it("uses ev.date when only endTime is set (same-day timed event)", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [
          eventFact({
            date: "2026-04-27",
            startTime: "10:00",
            endTime: "17:00",
          }),
        ],
      },
      SHARE_URL,
    );
    expect(result?.endDate).toBe("2026-04-27T17:00:00.000+02:00");
  });

  it("falls back to article.title when eventFact title is empty", () => {
    const result = buildEventJsonLdInput(
      {
        title: "Fallback Title",
        articleType: "event",
        body: [eventFact({ title: "   ", date: "2026-04-27" })],
      },
      SHARE_URL,
    );
    expect(result?.name).toBe("Fallback Title");
  });

  it("prefers eventFact title when set", () => {
    const result = buildEventJsonLdInput(
      {
        title: "Article Title",
        articleType: "event",
        body: [eventFact({ title: "Event Title", date: "2026-04-27" })],
      },
      SHARE_URL,
    );
    expect(result?.name).toBe("Event Title");
  });

  it("drops a blank address instead of emitting an empty streetAddress", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [eventFact({ date: "2026-04-27", address: "   " })],
      },
      SHARE_URL,
    );
    expect(result?.address).toBeUndefined();
  });

  it("forwards location + address when set", () => {
    const result = buildEventJsonLdInput(
      {
        ...baseArticle,
        articleType: "event",
        body: [
          eventFact({
            date: "2026-04-27",
            location: "Sportpark Elewijt",
            address: "Driesstraat 39, 1982 Elewijt",
          }),
        ],
      },
      SHARE_URL,
    );
    expect(result?.location).toBe("Sportpark Elewijt");
    expect(result?.address).toBe("Driesstraat 39, 1982 Elewijt");
  });
});
