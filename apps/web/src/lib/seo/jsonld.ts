import type {
  BreadcrumbList,
  Event as EventSchema,
  FAQPage,
  ItemList,
  MergeLeafTypes,
  NewsArticle,
  OrganizationLeaf,
  SportsClubLeaf,
  WithContext,
} from "schema-dts";

import type { MatchStatus } from "@kcvv/api-contract";
import { SITE_CONFIG, EXTERNAL_LINKS } from "@/lib/constants";
import { toMatchDisplayZone } from "@/lib/utils/dates";

/** Loose JSON-LD document type — allows arbitrary Schema.org properties */
interface JsonLdDocument {
  "@context": "https://schema.org";
  "@type": string;
  [key: string]: unknown;
}

const LOGO_URL = `${SITE_CONFIG.siteUrl}/icon.png`;

/** The club's one postal address — read by the SportsClub and every home SportsEvent. */
const CLUB_ADDRESS = {
  "@type": "PostalAddress",
  streetAddress: "Driesstraat 32",
  addressLocality: "Elewijt",
  postalCode: "1982",
  addressCountry: "BE",
} as const;

/**
 * schema-dts models SportsClub under LocalBusiness, not SportsOrganization,
 * so `sport` is absent from SportsClubLeaf. Google Rich Results accept it
 * on SportsClub, so we add it via intersection.
 *
 * MergeLeafTypes produces `@type: ["SportsClub", "Organization"]` — the
 * JSON-LD multi-type array that Google explicitly supports.
 */
type SportsClubOrganization = MergeLeafTypes<
  [SportsClubLeaf, OrganizationLeaf]
> & { sport?: string };

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export type NonEmptyArray<T> = [T, ...T[]];

export const buildBreadcrumbJsonLd = (
  items: NonEmptyArray<BreadcrumbItem>,
): WithContext<BreadcrumbList> => {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem" as const,
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
};

/** One entry in an {@link buildItemListJsonLd} summary list. */
export interface ItemListEntry {
  /** Display name (match "Home — Away", or event title). */
  name: string;
  /** Absolute URL of the item's detail route (or an external target, e.g. a
   *  sponsor's own site on the /sponsors ItemList). */
  url: string;
}

/**
 * `ItemList` summary JSON-LD for a listing page — each entry is a `ListItem`
 * with `position`, `name`, and a `url` to its detail route. Deliberately a
 * *summary* (url + name only), **not** per-item `Event`/`SportsEvent` schema:
 * the rich item schema already lives on each detail page (e.g.
 * `/evenementen/[slug]`), so duplicating it on the index would be redundant.
 * Used by `/kalender` for its current-window feed.
 */
export const buildItemListJsonLd = (
  items: ItemListEntry[],
): WithContext<ItemList> => {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem" as const,
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
};

/**
 * Shape for the `about: Person` branch of NewsArticle. `url` is optional
 * — staff and custom subjects don't currently carry a resolvable URL in
 * the article projection (staff page slug = psdId, not yet selected by
 * `articles.groq`). Player subjects always carry psdId so their URL is
 * built at the call site.
 */
export interface PersonAboutInput {
  name: string;
  url?: string;
  image?: string;
  jobTitle?: string;
}

export interface NewsArticleInput {
  headline: string;
  datePublished: string;
  dateModified?: string;
  author?: string;
  image?: string;
  url: string;
  /**
   * Optional subject person — used for interview articles to emit
   * `about: { @type: Person }`. schema.org has no canonical Interview
   * type; Google accepts NewsArticle + about:Person as the fallback.
   */
  about?: PersonAboutInput;
  /**
   * Optional related match for matchPreview / matchRecap articles. The
   * `SportsEvent` is emitted inline under `mentions` (preview — references
   * an upcoming match) or `about` (recap — covers a played match), reusing
   * {@link buildSportsEventJsonLd} so the SportsEvent shape isn't
   * duplicated. The nested node drops its own `@context`. Match articles
   * never carry a Person subject, so this never collides with `about`
   * above.
   */
  sportsEvent?: {
    relation: "about" | "mentions";
    data: SportsEventInput;
  };
}

export const buildSportsClubJsonLd =
  (): WithContext<SportsClubOrganization> => {
    return {
      "@context": "https://schema.org",
      "@type": ["SportsClub", "Organization"],
      name: SITE_CONFIG.title,
      url: SITE_CONFIG.siteUrl,
      logo: LOGO_URL,
      // No foundingDate: 1909 is inherited via mergers, and a Date-typed field
      // has no room for that qualification — see PRODUCT.md "Origin is told,
      // never asserted" (#2435).
      sameAs: [EXTERNAL_LINKS.facebook, EXTERNAL_LINKS.instagram],
      sport: "Soccer",
      address: CLUB_ADDRESS,
    };
  };

export const buildNewsArticleJsonLd = (
  input: NewsArticleInput,
): WithContext<NewsArticle> => {
  const doc: WithContext<NewsArticle> = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: input.headline,
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    author: {
      "@type": "Organization",
      name: input.author ?? SITE_CONFIG.title,
    },
    image: input.image,
    publisher: {
      "@type": "Organization",
      name: SITE_CONFIG.title,
      logo: {
        "@type": "ImageObject",
        url: LOGO_URL,
      },
    },
    url: input.url,
    ...(input.about
      ? {
          about: {
            "@type": "Person" as const,
            name: input.about.name,
            ...(input.about.url !== undefined ? { url: input.about.url } : {}),
            ...(input.about.image !== undefined
              ? { image: input.about.image }
              : {}),
            ...(input.about.jobTitle !== undefined
              ? { jobTitle: input.about.jobTitle }
              : {}),
          },
        }
      : {}),
  };

  // Nest the related match's SportsEvent under about (recap) / mentions
  // (preview). schema-dts types about/mentions as `Thing`; our SportsEvent
  // builder returns the loose JsonLdDocument shape, so assign through a
  // `Record` cast rather than widening the strict NewsArticle literal above.
  if (input.sportsEvent) {
    const event = buildSportsEventJsonLd(input.sportsEvent.data) as Record<
      string,
      unknown
    >;
    delete event["@context"];
    (doc as unknown as Record<string, unknown>)[input.sportsEvent.relation] =
      event;
  }

  return doc;
};

export interface PersonInput {
  name: string;
  url: string;
  image?: string;
  jobTitle?: string;
}

export const buildPersonJsonLd = (input: PersonInput): JsonLdDocument => {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: input.name,
    url: input.url,
    image: input.image,
    jobTitle: input.jobTitle,
    affiliation: {
      "@type": "Organization",
      name: SITE_CONFIG.title,
    },
  };
};

export interface SportsTeamInput {
  name: string;
  url: string;
}

export const buildSportsTeamJsonLd = (
  input: SportsTeamInput,
): JsonLdDocument => {
  return {
    "@context": "https://schema.org",
    "@type": "SportsTeam",
    name: input.name,
    url: input.url,
    sport: "Soccer",
    memberOf: {
      "@type": "Organization",
      name: SITE_CONFIG.title,
    },
  };
};

export interface SportsEventInput {
  name: string;
  /** BFF match date (Brussels wall-clock in UTC fields) — pass it unchanged. */
  kickoff: Date;
  homeTeamName: string;
  awayTeamName: string;
  status: MatchStatus;
  url: string;
  /** BFF `venue` — only set for home fixtures; its presence marks a KCVV home match. */
  venue?: string;
  homeTeamLogo?: string;
  awayTeamLogo?: string;
  competition?: string;
}

const mapEventStatus = (status: SportsEventInput["status"]): string => {
  switch (status) {
    case "postponed":
    case "stopped":
      return "https://schema.org/EventPostponed";
    case "cancelled":
      return "https://schema.org/EventCancelled";
    case "scheduled":
    case "finished":
    case "forfeited":
      return "https://schema.org/EventScheduled";
  }
};

export interface FAQEntry {
  /** The user-facing question */
  question: string;
  /** Plain-text answer (steps joined into a single paragraph) */
  answer: string;
}

/**
 * Build a Schema.org FAQPage document for the /hulp page so search
 * engines can surface KCVV's responsibility paths as FAQ rich results.
 */
export const buildFAQPageJsonLd = (
  entries: ReadonlyArray<FAQEntry>,
): WithContext<FAQPage> => {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((entry) => ({
      "@type": "Question" as const,
      name: entry.question,
      acceptedAnswer: {
        "@type": "Answer" as const,
        text: entry.answer,
      },
    })),
  };
};

export interface EventJsonLdInput {
  name: string;
  /** ISO date (YYYY-MM-DD) or ISO datetime — consumers pass through eventFact.date as-is. */
  startDate: string;
  /** Optional ISO end date/time. */
  endDate?: string;
  /** Venue / room name, emitted as Place. Required: Google flags an Event without a location (#3910). */
  location: string;
  /** Street address — nested under the Place. */
  address?: string;
  url: string;
  image?: string;
}

/**
 * Schema.org `Event` for editorial event articles (tournaments, parties,
 * training camps). Distinct from `buildSportsEventJsonLd` which models
 * matches as `SportsEvent`.
 *
 * Populated from the first `eventFact` block in the article body via
 * the article page route.
 */
export const buildEventJsonLd = (
  input: EventJsonLdInput,
): WithContext<EventSchema> => {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: input.name,
    startDate: input.startDate,
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    url: input.url,
    eventStatus: "https://schema.org/EventScheduled",
    ...(input.image !== undefined ? { image: input.image } : {}),
    organizer: {
      "@type": "Organization",
      name: SITE_CONFIG.title,
      url: SITE_CONFIG.siteUrl,
    },
    location: {
      "@type": "Place" as const,
      name: input.location,
      ...(input.address !== undefined
        ? {
            address: {
              "@type": "PostalAddress" as const,
              streetAddress: input.address,
            },
          }
        : {}),
    },
  };
};

/** The slice of an event page's view model that `Event` JSON-LD reads. */
export interface EventPageJsonLdSource {
  title: string;
  dateStart: string;
  dateEnd?: string | null;
  coverImageUrl?: string | null;
  location?: string | null;
}

/**
 * Maps an event page's view model to `EventJsonLdInput`, or `undefined` when
 * Google would flag the `Event`: no (or a blank) place, or a blank start date
 * (the repository coalesces a missing `dateStart` to `""`). Mirrors the
 * article path's `buildEventJsonLdInput` guards (#3910).
 */
export const buildEventPageJsonLdInput = (
  event: EventPageJsonLdSource,
  url: string,
): EventJsonLdInput | undefined => {
  const location = event.location?.trim();
  if (!location || !event.dateStart.trim()) return undefined;
  return {
    name: event.title,
    startDate: event.dateStart,
    endDate: event.dateEnd ?? undefined,
    location,
    url,
    image: event.coverImageUrl ?? undefined,
  };
};

export const buildSportsEventJsonLd = (
  input: SportsEventInput,
): JsonLdDocument => {
  const homeTeam = { "@type": "SportsTeam" as const, name: input.homeTeamName };
  const awayTeam = { "@type": "SportsTeam" as const, name: input.awayTeamName };
  const logos = [input.homeTeamLogo, input.awayTeamLogo].filter(
    (logo): logo is string => !!logo,
  );
  const kickoff = toMatchDisplayZone(input.kickoff);
  const isHome = !!input.venue;

  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: input.name,
    startDate: kickoff.toISO()!,
    url: input.url,
    eventStatus: mapEventStatus(input.status),
    description: `${input.homeTeamName} tegen ${input.awayTeamName} op ${kickoff.toFormat("cccc d MMMM yyyy")}${input.competition ? ` (${input.competition})` : ""}.`,
    image: logos.length > 0 ? logos : [LOGO_URL],
    homeTeam,
    awayTeam,
    performer: [homeTeam, awayTeam],
    // The BFF only sets `venue` for home fixtures. An away ground has no
    // address in PSD, so it is a name-only Place — never a guessed street.
    location: {
      "@type": "Place" as const,
      name: input.venue || input.homeTeamName,
      ...(isHome ? { address: CLUB_ADDRESS } : {}),
    },
    organizer: {
      "@type": "SportsOrganization" as const,
      name: input.homeTeamName,
      ...(isHome ? { url: SITE_CONFIG.siteUrl } : {}),
    },
  };
};
