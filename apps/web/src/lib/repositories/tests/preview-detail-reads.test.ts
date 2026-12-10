import { describe, expect, it } from "vitest";

// "Voorbeeld" (#3619, #3660): the Event, Page and photo-gallery detail pages
// render a Sanity draft by reading through the drafts client. A publication
// window, a `drafts.` exclusion or a date filter in one of these by-slug
// queries would 404 a never-published document in preview, so this pins that
// the query text carries none of those filters. (The slug-only params are
// each repository's own test; which client a preview read goes through is
// `SanityService.layer`'s job, `sanity-service.test.ts`; Article keeps its own
// window and `$preview` switch: `article.repository.test.ts`.)

import { EVENT_BY_SLUG_QUERY } from "../event.repository";
import { PAGE_BY_SLUG_QUERY } from "../page.repository";
import { GALLERY_BY_SLUG_QUERY } from "../photoGallery.repository";

/** Anything that would hide a never-published or not-yet-live document. */
const HIDING_FILTER = /publishedAt\s*<|unpublishAt|now\(\)|drafts\./;

describe.each([
  { type: "event", query: EVENT_BY_SLUG_QUERY },
  { type: "page", query: PAGE_BY_SLUG_QUERY },
  { type: "photoGallery", query: GALLERY_BY_SLUG_QUERY },
])("$type by slug", ({ type, query }) => {
  it("reads the document of its own type", () => {
    expect(query).toContain(`_type == "${type}"`);
  });

  it("carries no filter that hides a never-published document", () => {
    expect(query).not.toMatch(HIDING_FILTER);
  });
});
