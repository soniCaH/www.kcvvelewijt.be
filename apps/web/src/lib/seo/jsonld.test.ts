import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  buildSportsClubJsonLd,
  buildNewsArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
  buildPersonJsonLd,
  buildSportsTeamJsonLd,
  buildSportsEventJsonLd,
  buildEventJsonLd,
  buildEventPageJsonLdInput,
  type NewsArticleInput,
  type PersonInput,
  type SportsTeamInput,
  type SportsEventInput,
  type EventJsonLdInput,
} from "./jsonld";

// JSON-LD tests assert on runtime shape, not compile-time types: any key reads as a nested node.
interface AnyJsonLd {
  [key: string]: AnyJsonLd;
}

describe("buildSportsClubJsonLd", () => {
  it("returns a valid SportsClub + Organization schema", () => {
    const result = buildSportsClubJsonLd();

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toEqual(["SportsClub", "Organization"]);
    expect(result.name).toBe("KCVV Elewijt");
    expect(result.url).toBe("https://www.kcvvelewijt.be");
    expect(result.sport).toBe("Soccer");
    expect(result.foundingDate).toBeUndefined();
  });

  it("includes an absolute logo URL", () => {
    const result = buildSportsClubJsonLd();

    expect(result.logo).toMatch(/^https:\/\/www\.kcvvelewijt\.be\//);
  });

  it("includes sameAs as an array of URLs", () => {
    const result = buildSportsClubJsonLd();

    expect(Array.isArray(result.sameAs)).toBe(true);
    for (const url of result.sameAs as string[]) {
      expect(url).toMatch(/^https?:\/\//);
    }
  });

  it("includes a PostalAddress", () => {
    const result = buildSportsClubJsonLd();

    expect(result.address).toBeDefined();
    const address = result.address as {
      "@type": string;
      streetAddress: string;
      addressLocality: string;
      addressCountry: string;
    };
    expect(address["@type"]).toBe("PostalAddress");
    // Lock the canonical official address — was wrongly "Driesstraat 39".
    expect(address.streetAddress).toBe("Driesstraat 32");
    expect(address.addressLocality).toBeDefined();
    expect(address.addressCountry).toBe("BE");
  });
});

describe("buildNewsArticleJsonLd", () => {
  const input: NewsArticleInput = {
    headline: "Test Article Title",
    datePublished: "2026-03-15T10:00:00Z",
    dateModified: "2026-03-16T12:00:00Z",
    author: "KCVV Elewijt",
    image: "https://cdn.sanity.io/images/test/cover.webp",
    url: "https://www.kcvvelewijt.be/nieuws/test-article",
  };

  it("returns a valid NewsArticle schema", () => {
    const result = buildNewsArticleJsonLd(input);

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("NewsArticle");
    expect(result.headline).toBe("Test Article Title");
    expect(result.datePublished).toBe("2026-03-15T10:00:00Z");
    expect(result.dateModified).toBe("2026-03-16T12:00:00Z");
    expect(result.url).toBe("https://www.kcvvelewijt.be/nieuws/test-article");
  });

  it("includes author as an Organization", () => {
    const result = buildNewsArticleJsonLd(input);

    expect(result.author).toEqual({
      "@type": "Organization",
      name: "KCVV Elewijt",
    });
  });

  it("includes publisher with logo", () => {
    const result = buildNewsArticleJsonLd(input);

    const publisher = result.publisher as {
      "@type": string;
      name: string;
      logo: { "@type": string };
    };
    expect(publisher["@type"]).toBe("Organization");
    expect(publisher.name).toBe("KCVV Elewijt");
    expect(publisher.logo).toBeDefined();
    expect(publisher.logo["@type"]).toBe("ImageObject");
  });

  it("includes image as absolute URL", () => {
    const result = buildNewsArticleJsonLd(input);

    expect(result.image).toBe("https://cdn.sanity.io/images/test/cover.webp");
  });

  it("handles missing optional fields", () => {
    const minimal: NewsArticleInput = {
      headline: "Minimal Article",
      datePublished: "2026-01-01",
      url: "https://www.kcvvelewijt.be/nieuws/minimal",
    };
    const result = buildNewsArticleJsonLd(minimal);

    expect(result.headline).toBe("Minimal Article");
    expect(result.dateModified).toBeUndefined();
    expect(result.image).toBeUndefined();
    expect(result.author).toEqual({
      "@type": "Organization",
      name: "KCVV Elewijt",
    });
  });

  it("emits `about: Person` when subject is provided (interview branch)", () => {
    const result = buildNewsArticleJsonLd({
      ...input,
      about: {
        name: "Jan Janssen",
        url: "https://www.kcvvelewijt.be/spelers/123",
        image: "https://cdn.sanity.io/images/test/jan.webp",
        jobTitle: "Aanvaller",
      },
    }) as unknown as AnyJsonLd;

    expect(result.about).toBeDefined();
    expect(result.about["@type"]).toBe("Person");
    expect(result.about.name).toBe("Jan Janssen");
    expect(result.about.url).toBe("https://www.kcvvelewijt.be/spelers/123");
    expect(result.about.image).toBe(
      "https://cdn.sanity.io/images/test/jan.webp",
    );
    expect(result.about.jobTitle).toBe("Aanvaller");
  });

  it("omits `about` when subject is not provided", () => {
    const result = buildNewsArticleJsonLd(input) as unknown as AnyJsonLd;
    expect(result.about).toBeUndefined();
  });

  it("emits `about: Person` without url when subject has no URL (staff/custom)", () => {
    const result = buildNewsArticleJsonLd({
      ...input,
      about: {
        name: "Piet Pieters",
        jobTitle: "Jeugdcoördinator",
        image: "https://cdn.sanity.io/images/test/piet.webp",
      },
    }) as unknown as AnyJsonLd;

    expect(result.about["@type"]).toBe("Person");
    expect(result.about.name).toBe("Piet Pieters");
    expect(result.about.url).toBeUndefined();
    expect(result.about.jobTitle).toBe("Jeugdcoördinator");
  });

  const SPORTS_EVENT_DATA = {
    name: "KCVV Elewijt vs Racing Mechelen",
    kickoff: new Date(Date.UTC(2026, 8, 13, 15, 0)),
    homeTeamName: "KCVV Elewijt",
    awayTeamName: "Racing Mechelen",
    status: "finished" as const,
    url: "https://www.kcvvelewijt.be/wedstrijd/12345",
    venue: "Driesstraat",
  };

  it("nests the SportsEvent under `about` for a recap, without its own @context", () => {
    const result = buildNewsArticleJsonLd({
      ...input,
      sportsEvent: { relation: "about", data: SPORTS_EVENT_DATA },
    }) as unknown as AnyJsonLd;

    expect(result.about["@type"]).toBe("SportsEvent");
    expect(result.about.name).toBe("KCVV Elewijt vs Racing Mechelen");
    expect(result.about.url).toBe("https://www.kcvvelewijt.be/wedstrijd/12345");
    expect(result.about.homeTeam.name).toBe("KCVV Elewijt");
    // Nested nodes inherit the document @context — they must not carry one.
    expect(result.about["@context"]).toBeUndefined();
    expect(result.mentions).toBeUndefined();
  });

  it("nests the SportsEvent under `mentions` for a preview", () => {
    const result = buildNewsArticleJsonLd({
      ...input,
      sportsEvent: {
        relation: "mentions",
        data: { ...SPORTS_EVENT_DATA, status: "scheduled" },
      },
    }) as unknown as AnyJsonLd;

    expect(result.mentions["@type"]).toBe("SportsEvent");
    expect(result.mentions.eventStatus).toBe(
      "https://schema.org/EventScheduled",
    );
    expect(result.mentions["@context"]).toBeUndefined();
    expect(result.about).toBeUndefined();
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("returns a valid BreadcrumbList schema", () => {
    const result = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://www.kcvvelewijt.be" },
    ]);

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("BreadcrumbList");
  });

  it("creates ListItem elements with correct positions", () => {
    const result = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://www.kcvvelewijt.be" },
      { name: "Nieuws", url: "https://www.kcvvelewijt.be/nieuws" },
      {
        name: "Test Article",
        url: "https://www.kcvvelewijt.be/nieuws/test-article",
      },
    ]);

    const items = result.itemListElement as Array<{
      "@type": string;
      position: number;
      name: string;
      item: string;
    }>;
    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: "https://www.kcvvelewijt.be",
    });
    expect(items[1]).toEqual({
      "@type": "ListItem",
      position: 2,
      name: "Nieuws",
      item: "https://www.kcvvelewijt.be/nieuws",
    });
    expect(items[2]).toEqual({
      "@type": "ListItem",
      position: 3,
      name: "Test Article",
      item: "https://www.kcvvelewijt.be/nieuws/test-article",
    });
  });

  it("handles a single Home breadcrumb", () => {
    const result = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://www.kcvvelewijt.be" },
    ]);

    const items = result.itemListElement as Array<{
      "@type": string;
      position: number;
    }>;
    expect(items).toHaveLength(1);
    expect(items[0].position).toBe(1);
  });

  // Regression coverage for the three trail-label corrections #2570 makes.
  // `buildBreadcrumbJsonLd` itself is generic — it echoes whatever array a
  // caller hands it — so pinning a hand-typed literal here would only prove
  // the builder works, never guard the correction: it cannot fail if
  // `/spelers/[slug]` reverts its label back to the club name. These read
  // each route's own source instead. `cross-page-consistency.test.ts`'s
  // Rule 9 (#2570) already reads the same three files to check the
  // up-link's *target* URL against the trail, but Rule 9 never extracts
  // `name:` — a route whose URL stays correct while its label regresses is
  // invisible to it. This is that other half, kept here rather than folded
  // into Rule 9 because it is a `name:`-shape review of jsonld's own callers,
  // not a route/up-link agreement check. Reads the route's own file directly
  // rather than a second parent map (#2428 §4 forbids one).
  describe("corrected trail labels (#2570)", () => {
    const appDir = resolve(__dirname, "../../app");

    /** Every `name:` value in a route file's first
     *  `buildBreadcrumbJsonLd([...])` call, in trail order. */
    const routeBreadcrumbNames = (relPath: string): string[] => {
      const source = readFileSync(resolve(appDir, relPath), "utf8");
      const call = /buildBreadcrumbJsonLd\(\s*\[([\s\S]*?)\]\s*\)/.exec(source);
      if (!call) {
        throw new Error(
          `${relPath}: no buildBreadcrumbJsonLd([...]) call found`,
        );
      }
      return [
        ...call[1]!.matchAll(/\bname:\s*("(?:\\.|[^"\\])*"|[^,}]+)/g),
      ].map((m) => m[1]!.trim());
    };

    it("/spelers/[slug] names its parent 'Ploegen', not the club name", () => {
      const names = routeBreadcrumbNames("(main)/spelers/[slug]/page.tsx");
      expect(names[names.length - 2]).toBe('"Ploegen"');
    });

    it("/staf/[slug] simplifies to Home → Hulp → name, dropping the Club/Staf segments and the #structuur anchor", () => {
      const names = routeBreadcrumbNames("(main)/staf/[slug]/page.tsx");
      expect(names).toHaveLength(3);
      expect(names[1]).toBe('"Hulp"');
    });

    it("/club/[slug] and its leaves name the parent 'De club', not 'Club'", () => {
      const names = routeBreadcrumbNames("(main)/club/[slug]/page.tsx");
      expect(names[names.length - 2]).toBe('"De club"');
    });
  });
});

describe("buildItemListJsonLd", () => {
  it("builds an ItemList of ListItems with position/name/url", () => {
    const result = buildItemListJsonLd([
      { name: "KCVV — Zemst", url: "https://www.kcvvelewijt.be/wedstrijd/7" },
      {
        name: "Spaghetti-avond",
        url: "https://www.kcvvelewijt.be/evenementen/s",
      },
    ]);

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("ItemList");
    const items = result.itemListElement as Array<{
      "@type": string;
      position: number;
      name: string;
      url: string;
    }>;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      "@type": "ListItem",
      position: 1,
      name: "KCVV — Zemst",
      url: "https://www.kcvvelewijt.be/wedstrijd/7",
    });
    expect(items[1].position).toBe(2);
  });

  it("returns an empty itemListElement for no items", () => {
    const result = buildItemListJsonLd([]);
    expect(result.itemListElement).toEqual([]);
  });
});

describe("buildPersonJsonLd", () => {
  const playerInput: PersonInput = {
    name: "Jan Janssen",
    url: "https://www.kcvvelewijt.be/spelers/123",
    jobTitle: "Aanvaller",
    image: "https://cdn.sanity.io/images/test/player.webp",
  };

  it("returns a valid Person schema", () => {
    const result = buildPersonJsonLd(playerInput) as unknown as AnyJsonLd;

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("Person");
    expect(result.name).toBe("Jan Janssen");
    expect(result.url).toBe("https://www.kcvvelewijt.be/spelers/123");
    expect(result.jobTitle).toBe("Aanvaller");
    expect(result.image).toBe("https://cdn.sanity.io/images/test/player.webp");
  });

  it("includes affiliation as Organization stub", () => {
    const result = buildPersonJsonLd(playerInput) as unknown as AnyJsonLd;

    expect(result.affiliation["@type"]).toBe("Organization");
    expect(result.affiliation.name).toBe("KCVV Elewijt");
  });

  it("handles missing optional fields", () => {
    const minimal: PersonInput = {
      name: "Piet Pieters",
      url: "https://www.kcvvelewijt.be/staf/456",
    };
    const result = buildPersonJsonLd(minimal) as unknown as AnyJsonLd;

    expect(result.name).toBe("Piet Pieters");
    expect(result.image).toBeUndefined();
    expect(result.jobTitle).toBeUndefined();
  });
});

describe("buildSportsTeamJsonLd", () => {
  const teamInput: SportsTeamInput = {
    name: "KCVV Elewijt A",
    url: "https://www.kcvvelewijt.be/ploegen/a-ploeg",
  };

  it("returns a valid SportsTeam schema", () => {
    const result = buildSportsTeamJsonLd(teamInput) as unknown as AnyJsonLd;

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("SportsTeam");
    expect(result.name).toBe("KCVV Elewijt A");
    expect(result.url).toBe("https://www.kcvvelewijt.be/ploegen/a-ploeg");
    expect(result.sport).toBe("Soccer");
  });

  it("includes memberOf as Organization stub", () => {
    const result = buildSportsTeamJsonLd(teamInput) as unknown as AnyJsonLd;

    expect(result.memberOf["@type"]).toBe("Organization");
    expect(result.memberOf.name).toBe("KCVV Elewijt");
  });
});

describe("buildSportsEventJsonLd", () => {
  const matchInput: SportsEventInput = {
    name: "KCVV Elewijt vs FC Opponent",
    kickoff: new Date(Date.UTC(2026, 2, 15, 15, 0)),
    homeTeamName: "KCVV Elewijt",
    awayTeamName: "FC Opponent",
    status: "scheduled",
    url: "https://www.kcvvelewijt.be/wedstrijd/12345",
  };

  it("returns a valid SportsEvent schema", () => {
    const result = buildSportsEventJsonLd(matchInput) as unknown as AnyJsonLd;

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("SportsEvent");
    expect(result.name).toBe("KCVV Elewijt vs FC Opponent");
    expect(result.startDate).toBe("2026-03-15T15:00:00.000+01:00");
    expect(result.url).toBe("https://www.kcvvelewijt.be/wedstrijd/12345");
  });

  it.each([
    [
      "summer",
      new Date(Date.UTC(2026, 9, 17, 9, 15)),
      "2026-10-17T09:15:00.000+02:00",
    ],
    [
      "winter",
      new Date(Date.UTC(2026, 0, 17, 15, 0)),
      "2026-01-17T15:00:00.000+01:00",
    ],
    [
      "DST-end Sunday",
      new Date(Date.UTC(2026, 9, 25, 15, 0)),
      "2026-10-25T15:00:00.000+01:00",
    ],
    [
      "DST-start Sunday",
      new Date(Date.UTC(2026, 2, 29, 15, 0)),
      "2026-03-29T15:00:00.000+02:00",
    ],
  ])(
    "emits the %s wall-clock kickoff with its Brussels offset, never Z",
    (_label, kickoff, expected) => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        kickoff,
      }) as unknown as AnyJsonLd;
      expect(result.startDate).toBe(expected);
      expect(result.startDate).not.toMatch(/Z$/);
    },
  );

  it("includes homeTeam and awayTeam as SportsTeam stubs", () => {
    const result = buildSportsEventJsonLd(matchInput) as unknown as AnyJsonLd;

    expect(result.homeTeam["@type"]).toBe("SportsTeam");
    expect(result.homeTeam.name).toBe("KCVV Elewijt");
    expect(result.awayTeam["@type"]).toBe("SportsTeam");
    expect(result.awayTeam.name).toBe("FC Opponent");
  });

  it("maps 'scheduled' status to EventScheduled", () => {
    const result = buildSportsEventJsonLd({
      ...matchInput,
      status: "scheduled",
    }) as unknown as AnyJsonLd;
    expect(result.eventStatus).toBe("https://schema.org/EventScheduled");
  });

  it("maps 'finished' and 'forfeited' to EventScheduled", () => {
    const finished = buildSportsEventJsonLd({
      ...matchInput,
      status: "finished",
    }) as unknown as AnyJsonLd;
    expect(finished.eventStatus).toBe("https://schema.org/EventScheduled");

    const forfeited = buildSportsEventJsonLd({
      ...matchInput,
      status: "forfeited",
    }) as unknown as AnyJsonLd;
    expect(forfeited.eventStatus).toBe("https://schema.org/EventScheduled");
  });

  it("maps 'postponed' and 'stopped' to EventPostponed", () => {
    const postponed = buildSportsEventJsonLd({
      ...matchInput,
      status: "postponed",
    }) as unknown as AnyJsonLd;
    expect(postponed.eventStatus).toBe("https://schema.org/EventPostponed");

    const stopped = buildSportsEventJsonLd({
      ...matchInput,
      status: "stopped",
    }) as unknown as AnyJsonLd;
    expect(stopped.eventStatus).toBe("https://schema.org/EventPostponed");
  });

  it("includes location when venue is provided", () => {
    const result = buildSportsEventJsonLd({
      ...matchInput,
      venue: "Driesstraat 39, Elewijt",
    }) as unknown as AnyJsonLd;

    expect(result.location["@type"]).toBe("Place");
    expect(result.location.name).toBe("Driesstraat 39, Elewijt");
  });

  describe("location", () => {
    it("home (venue present): Place named after the venue, with the club PostalAddress", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        venue: "Sportpark Elewijt, Driesstraat 32, 1982 Elewijt",
      }) as unknown as AnyJsonLd;

      expect(result.location).toEqual({
        "@type": "Place",
        name: "Sportpark Elewijt, Driesstraat 32, 1982 Elewijt",
        address: buildSportsClubJsonLd().address,
      });
      expect(result.location.address).toEqual({
        "@type": "PostalAddress",
        streetAddress: "Driesstraat 32",
        addressLocality: "Elewijt",
        postalCode: "1982",
        addressCountry: "BE",
      });
    });

    it("away (no venue): Place named after the home team, no address", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        homeTeamName: "FC Opponent",
        awayTeamName: "KCVV Elewijt",
      }) as unknown as AnyJsonLd;

      expect(result.location).toEqual({
        "@type": "Place",
        name: "FC Opponent",
      });
      expect(result.location.address).toBeUndefined();
    });
  });

  describe("organizer", () => {
    it("home: the home club, with the site url", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        venue: "Sportpark Elewijt",
      }) as unknown as AnyJsonLd;

      expect(result.organizer).toEqual({
        "@type": "SportsOrganization",
        name: "KCVV Elewijt",
        url: "https://www.kcvvelewijt.be",
      });
    });

    it("away: the home club by name only, no url", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        homeTeamName: "FC Opponent",
        awayTeamName: "KCVV Elewijt",
      }) as unknown as AnyJsonLd;

      expect(result.organizer).toEqual({
        "@type": "SportsOrganization",
        name: "FC Opponent",
      });
    });
  });

  it("performer lists both teams as the homeTeam / awayTeam objects", () => {
    const result = buildSportsEventJsonLd(matchInput) as unknown as AnyJsonLd;

    expect(result.performer).toEqual([result.homeTeam, result.awayTeam]);
  });

  describe("image", () => {
    it("lists the team logos the match carries", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        homeTeamLogo: "https://cdn.example/home.png",
        awayTeamLogo: "https://cdn.example/away.png",
      }) as unknown as AnyJsonLd;

      expect(result.image).toEqual([
        "https://cdn.example/home.png",
        "https://cdn.example/away.png",
      ]);
    });

    it("omits a missing logo without leaving a hole", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        awayTeamLogo: "https://cdn.example/away.png",
      }) as unknown as AnyJsonLd;

      expect(result.image).toEqual(["https://cdn.example/away.png"]);
    });

    it("falls back to the club logo when neither team has one", () => {
      const result = buildSportsEventJsonLd(matchInput) as unknown as AnyJsonLd;

      expect(result.image).toEqual(["https://www.kcvvelewijt.be/icon.png"]);
    });
  });

  describe("description", () => {
    it("is a Dutch sentence with teams, date and competition", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        kickoff: new Date(Date.UTC(2026, 9, 25, 15, 0)),
        competition: "3e Provinciale B",
      }) as unknown as AnyJsonLd;

      expect(result.description).toBe(
        "KCVV Elewijt tegen FC Opponent op zondag 25 oktober 2026 (3e Provinciale B).",
      );
    });

    it("leaves the competition part out when absent", () => {
      const result = buildSportsEventJsonLd({
        ...matchInput,
        kickoff: new Date(Date.UTC(2026, 9, 25, 15, 0)),
      }) as unknown as AnyJsonLd;

      expect(result.description).toBe(
        "KCVV Elewijt tegen FC Opponent op zondag 25 oktober 2026.",
      );
    });
  });

  it("never emits offers", () => {
    const result = buildSportsEventJsonLd({
      ...matchInput,
      venue: "Sportpark Elewijt",
    }) as unknown as AnyJsonLd;

    expect(result).not.toHaveProperty("offers");
  });
});

describe("buildEventPageJsonLdInput", () => {
  const event = {
    title: "Quiz Night",
    dateStart: "2026-04-27T19:00:00.000Z",
    dateEnd: null,
    coverImageUrl: null,
    location: "Kantine KCVV",
  };
  const url = "https://www.kcvvelewijt.be/evenementen/quiz-night";

  it("maps an event that has a location and a start date", () => {
    expect(buildEventPageJsonLdInput(event, url)).toEqual({
      name: "Quiz Night",
      startDate: "2026-04-27T19:00:00.000Z",
      endDate: undefined,
      location: "Kantine KCVV",
      url,
      image: undefined,
    });
  });

  it("trims the location", () => {
    expect(
      buildEventPageJsonLdInput({ ...event, location: "  Kantine KCVV " }, url)
        ?.location,
    ).toBe("Kantine KCVV");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty", ""],
    ["whitespace-only", "  \n "],
  ])("returns undefined when the location is %s", (_label, location) => {
    expect(
      buildEventPageJsonLdInput({ ...event, location }, url),
    ).toBeUndefined();
  });

  it.each([
    ["empty", ""],
    ["whitespace-only", "  "],
  ])("returns undefined when the start date is %s", (_label, dateStart) => {
    expect(
      buildEventPageJsonLdInput({ ...event, dateStart }, url),
    ).toBeUndefined();
  });
});

describe("buildEventJsonLd", () => {
  const base: EventJsonLdInput = {
    name: "Lentetornooi U13",
    startDate: "2026-04-27",
    location: "Sportpark Elewijt",
    url: "https://www.kcvvelewijt.be/nieuws/lentetornooi-u13",
  };

  it("returns a valid Event schema", () => {
    const result = buildEventJsonLd(base) as unknown as AnyJsonLd;

    expect(result["@context"]).toBe("https://schema.org");
    expect(result["@type"]).toBe("Event");
    expect(result.name).toBe("Lentetornooi U13");
    expect(result.startDate).toBe("2026-04-27");
    expect(result.url).toBe(
      "https://www.kcvvelewijt.be/nieuws/lentetornooi-u13",
    );
  });

  it("omits endDate / image when not provided", () => {
    const result = buildEventJsonLd(base) as unknown as AnyJsonLd;
    expect(result.endDate).toBeUndefined();
    expect(result.image).toBeUndefined();
  });

  it("includes endDate when provided", () => {
    const result = buildEventJsonLd({
      ...base,
      endDate: "2026-04-29",
    }) as unknown as AnyJsonLd;
    expect(result.endDate).toBe("2026-04-29");
  });

  it("emits Place location with address when location + address are provided", () => {
    const result = buildEventJsonLd({
      ...base,
      location: "Sportpark Elewijt",
      address: "Driesstraat 39, 1982 Elewijt",
    }) as unknown as AnyJsonLd;

    expect(result.location["@type"]).toBe("Place");
    expect(result.location.name).toBe("Sportpark Elewijt");
    expect(result.location.address["@type"]).toBe("PostalAddress");
    expect(result.location.address.streetAddress).toBe(
      "Driesstraat 39, 1982 Elewijt",
    );
  });

  it("emits Place location without address when only location is provided", () => {
    const result = buildEventJsonLd({
      ...base,
      location: "Kantine KCVV",
    }) as unknown as AnyJsonLd;

    expect(result.location["@type"]).toBe("Place");
    expect(result.location.name).toBe("Kantine KCVV");
    expect(result.location.address).toBeUndefined();
  });

  it("defaults eventStatus to EventScheduled", () => {
    const result = buildEventJsonLd(base) as unknown as AnyJsonLd;
    expect(result.eventStatus).toBe("https://schema.org/EventScheduled");
  });

  it("includes image when provided", () => {
    const result = buildEventJsonLd({
      ...base,
      image: "https://cdn.sanity.io/images/test/event.webp",
    }) as unknown as AnyJsonLd;
    expect(result.image).toBe("https://cdn.sanity.io/images/test/event.webp");
  });

  it("includes organizer as KCVV Elewijt Organization", () => {
    const result = buildEventJsonLd(base) as unknown as AnyJsonLd;
    expect(result.organizer["@type"]).toBe("Organization");
    expect(result.organizer.name).toBe("KCVV Elewijt");
  });
});
