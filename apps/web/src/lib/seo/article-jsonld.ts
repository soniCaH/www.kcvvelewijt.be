import type { PortableTextBlock } from "@portabletext/react";
import { DateTime } from "luxon";
import { SITE_CONFIG } from "@/lib/constants";
import { CLUB_TIMEZONE } from "@/lib/utils/dates";
import type { EventJsonLdInput, PersonAboutInput } from "./jsonld";

interface ArticleSubjectPlayerRef {
  firstName?: string | null;
  lastName?: string | null;
  psdId?: string | null;
  position?: string | null;
  transparentImageUrl?: string | null;
  psdImageUrl?: string | null;
}

interface ArticleSubjectStaffRef {
  firstName?: string | null;
  lastName?: string | null;
  functionTitle?: string | null;
  photoUrl?: string | null;
  psdImageUrl?: string | null;
}

interface ArticleSubjectLike {
  kind?: "player" | "staff" | "custom" | null;
  playerRef?: ArticleSubjectPlayerRef | null;
  staffRef?: ArticleSubjectStaffRef | null;
  customName?: string | null;
  customRole?: string | null;
  customPhotoUrl?: string | null;
}

export interface ArticleForSeo {
  title: string;
  articleType?: string | null;
  subjects?: ArticleSubjectLike[] | null;
  body?: unknown;
  coverImageUrl?: string | null;
}

/**
 * Interview branch (design §12): derive the `about: Person` input for the
 * NewsArticle JSON-LD from the article's first subject. schema.org has
 * no canonical Interview type — NewsArticle + about:Person is the fallback
 * Google's Rich Results Test accepts.
 *
 * Multi-subject interviews (#1358): only the first subject drives the
 * JSON-LD `about` today. Co-subject JSON-LD (emitting `about` as an
 * array of Persons) is tracked as a future SEO polish — Google handles
 * the multi-Person shape, but the upstream `PersonAboutInput` type and
 * the `NewsArticle` builder accept a single Person; expanding both is
 * out of scope for this issue.
 *
 * Player subjects resolve with a profile URL (/spelers/{psdId}). Staff
 * and custom subjects resolve without a URL — the article projection
 * doesn't carry staff psdId today, and custom subjects have no canonical
 * profile page. Unknown kinds return undefined rather than falling
 * through to the last branch.
 */
export const buildAboutFromSubject = (
  article: ArticleForSeo,
): PersonAboutInput | undefined => {
  if (article.articleType !== "interview") return undefined;
  const subjects = Array.isArray(article.subjects) ? article.subjects : [];
  const subject = subjects[0] ?? null;
  if (!subject?.kind) return undefined;
  if (subject.kind === "player") {
    const p = subject.playerRef;
    if (!p) return undefined;
    const name = [p.firstName, p.lastName].filter(Boolean).join(" ").trim();
    if (!name) return undefined;
    return {
      name,
      url: p.psdId ? `${SITE_CONFIG.siteUrl}/spelers/${p.psdId}` : undefined,
      image: p.transparentImageUrl ?? p.psdImageUrl ?? undefined,
      jobTitle: p.position ?? undefined,
    };
  }
  if (subject.kind === "staff") {
    const s = subject.staffRef;
    if (!s) return undefined;
    const name = [s.firstName, s.lastName].filter(Boolean).join(" ").trim();
    if (!name) return undefined;
    return {
      name,
      image: s.photoUrl ?? s.psdImageUrl ?? undefined,
      jobTitle: s.functionTitle ?? undefined,
    };
  }
  if (subject.kind === "custom") {
    const name = subject.customName?.trim() ?? "";
    if (!name) return undefined;
    return {
      name,
      image: subject.customPhotoUrl ?? undefined,
      jobTitle: subject.customRole ?? undefined,
    };
  }
  return undefined;
};

/**
 * Combine a Brussels wall-clock date with an optional `HH:mm` time into an
 * offset-aware ISO (`+01:00` winter / `+02:00` summer), mirroring
 * `articleFactToIso` in `event.repository.ts`. No time — or a malformed one —
 * keeps the date-only value, so a typo never drops the date.
 */
const withTime = (date: string, time?: string | null): string => {
  const cleanTime = typeof time === "string" ? time.trim() : "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cleanTime)) return date;
  return (
    DateTime.fromISO(`${date}T${cleanTime}`, { zone: CLUB_TIMEZONE }).toISO() ??
    date
  );
};

type EventFactBlock = PortableTextBlock & {
  _type: "eventFact";
  title?: string;
  date?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  address?: string;
};

const isEventFactBlock = (
  b: PortableTextBlock & { _type?: string },
): b is EventFactBlock => b._type === "eventFact";

/**
 * Event branch (design §12): pull the first `eventFact` block out of the
 * body and map it to schema.org Event. Distinct from SportsEvent which
 * models matches.
 *
 * startDate combines date + startTime when the editor set a time; endDate
 * is only emitted when the editor explicitly set endDate or endTime —
 * synthesising a bare-date endDate alongside a timed startDate makes
 * Google render events as "ends before it starts".
 */
export const buildEventJsonLdInput = (
  article: ArticleForSeo,
  shareUrl: string,
): EventJsonLdInput | undefined => {
  if (article.articleType !== "event") return undefined;
  const body = article.body as Array<
    PortableTextBlock & { _type?: string }
  > | null;
  if (!Array.isArray(body)) return undefined;
  const ev = body.find(isEventFactBlock);
  if (!ev) return undefined;
  if (!ev.date) return undefined;
  // No place, no Event: Google flags `Missing field "location"` (#3910).
  const location = ev.location?.trim();
  if (!location) return undefined;
  const name = ev.title?.trim() || article.title;
  const endDate =
    ev.endDate || ev.endTime
      ? withTime(ev.endDate ?? ev.date, ev.endTime)
      : undefined;
  return {
    name,
    startDate: withTime(ev.date, ev.startTime),
    endDate,
    location,
    address: ev.address?.trim() || undefined,
    url: shareUrl,
    image: article.coverImageUrl ?? undefined,
  };
};
