/**
 * The `/inhoud` data (#3995, ADR 0003): four independent reads, each one a
 * *section* of the contents page, assembled into its groups. `page.tsx` runs
 * it; a test gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findArticlesPaginated } from "@/lib/repositories/article.repository";
import { findEvents } from "@/lib/repositories/event.repository";
import { findPages } from "@/lib/repositories/page.repository";
import { findTeams } from "@/lib/repositories/team.repository";
import { buildSiteContents } from "@/lib/utils/site-contents";

/**
 * `findArticlesPaginated` rather than the full article read: the paginated projection is the light
 * one (id, title, slug, date), where `findAll` also pulls every article's full
 * Portable Text body — a megabyte of prose to print 125 titles. The ceiling is
 * a slice bound, not a design limit; production holds 125 articles.
 */
const ARTICLE_ROW_CEILING = 1000;

/**
 * Each group is a *section* of the contents page, so a failed read degrades to
 * an absent group and keeps the other three (#2433 rule 3). `degradeSection`
 * and not `Effect.catch`: a Sanity read's typed `SanityReadError` (#2864)
 * is only half the failure surface `catch` would need to see — a stray
 * defect elsewhere in the same `Effect.gen` would still slip past it, where
 * `degradeSection`'s `catchCause` catches both.
 */
/**
 * Each group is a *section* of the contents page, so a failed read degrades to
 * an absent group and keeps the other three (#2433 rule 3). `degradeSection`
 * and not `Effect.catch`: a Sanity read's typed `SanityReadError` (#2864)
 * is only half the failure surface `catch` would need to see — a stray
 * defect elsewhere in the same `Effect.gen` would still slip past it, where
 * `degradeSection`'s `catchCause` catches both.
 */
export const loadInhoudPage = Effect.fn("loadInhoudPage")(function* () {
  const contents = yield* Effect.all(
    {
      teams: degradeSection(
        findTeams(),
        [],
        "[inhoud] teams unavailable — group omitted",
      ),
      articles: degradeSection(
        findArticlesPaginated({ offset: 0, limit: ARTICLE_ROW_CEILING }),
        [],
        "[inhoud] articles unavailable — group omitted",
      ),
      // The event read is date-gated to upcoming events, and stays that way:
      // `/evenementen` and the sitemap gate identically, so lifting it
      // here would make `/inhoud` the only surface on the site that
      // publishes past events. The decision sheet budgeted 80 rows off the
      // raw document count; production holds 81 event documents of which
      // 77 carry no slug, so at most 4 were ever linkable.
      events: degradeSection(
        findEvents(),
        [],
        "[inhoud] events unavailable — group omitted",
      ),
      pages: degradeSection(
        findPages(),
        [],
        "[inhoud] club pages unavailable — group omitted",
      ),
    },
    // Four independent Sanity reads. `Effect.all` is sequential by
    // default, which would make each revalidation four round trips deep
    // for no reason — `/kalender` runs its two the same way.
    { concurrency: "unbounded" },
  );
  return { groups: buildSiteContents(contents) };
});

export type InhoudPageData = Effect.Success<ReturnType<typeof loadInhoudPage>>;
