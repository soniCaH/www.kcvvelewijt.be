import { beforeEach, describe, expect, it, vi } from "vitest";
import { Effect } from "effect";

// "Voorbeeld" (#3619, #3660): the Event, Page and photo-gallery detail pages
// render a Sanity draft by reading through the drafts client. A publication
// window, a `drafts.` exclusion or a date filter in one of these by-slug
// queries would 404 a never-published document in preview, so this pins both:
// preview mode reads through the drafts client with the slug only, and the
// query text carries none of those filters. (Article keeps its own window and
// `$preview` switch: `article.repository.test.ts`.) The real `SanityService`
// runs over a fake `@sanity/client`, the third-party edge.

const { draftModeMock, publishedFetch, previewFetch } = vi.hoisted(() => ({
  draftModeMock: vi.fn(),
  publishedFetch: vi.fn(),
  previewFetch: vi.fn(),
}));
vi.mock("next/headers", () => ({ draftMode: () => draftModeMock() }));
vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: (...args: unknown[]) => publishedFetch(...args),
    withConfig: () => ({
      fetch: (...args: unknown[]) => previewFetch(...args),
    }),
  }),
}));

import { EventRepository, EventRepositoryLive } from "../event.repository";
import { findPageBySlug } from "../page.repository";
import { findGalleryBySlug } from "../photoGallery.repository";
import { SanityService } from "../../sanity/sanity-service";

/** Anything that would hide a never-published or not-yet-live document. */
const HIDING_FILTER = /publishedAt\s*<|unpublishAt|now\(\)|drafts\./;

const CASES: ReadonlyArray<{ type: string; run: () => Promise<unknown> }> = [
  {
    type: "event",
    run: () =>
      Effect.runPromise(
        Effect.flatMap(EventRepository, (repo) => repo.findBySlug("kamp")).pipe(
          Effect.provide(EventRepositoryLive),
        ),
      ),
  },
  {
    type: "page",
    run: () =>
      Effect.runPromise(
        findPageBySlug("kamp").pipe(Effect.provide(SanityService.layer)),
      ),
  },
  {
    type: "photoGallery",
    run: () =>
      Effect.runPromise(
        findGalleryBySlug("kamp").pipe(Effect.provide(SanityService.layer)),
      ),
  },
];

beforeEach(() => {
  publishedFetch.mockReset();
  previewFetch.mockReset();
  draftModeMock.mockReset();
});

describe.each(CASES)("$type by slug", ({ type, run }) => {
  it("reads the unpublished change through the drafts client in preview mode", async () => {
    draftModeMock.mockResolvedValue({ isEnabled: true });
    previewFetch.mockResolvedValueOnce(null);

    await run();

    expect(previewFetch).toHaveBeenCalledTimes(1);
    expect(previewFetch).toHaveBeenCalledWith(
      expect.stringContaining(`_type == "${type}"`),
      { slug: "kamp" },
    );
    expect(publishedFetch).not.toHaveBeenCalled();
  });

  it("carries no filter that hides a never-published document", async () => {
    draftModeMock.mockResolvedValue({ isEnabled: true });
    previewFetch.mockResolvedValueOnce(null);

    await run();

    const query = previewFetch.mock.calls[0]?.[0] as string;
    expect(query).not.toMatch(HIDING_FILTER);
  });

  it("keeps the published read for visitors", async () => {
    draftModeMock.mockResolvedValue({ isEnabled: false });
    publishedFetch.mockResolvedValueOnce(null);

    await run();

    expect(publishedFetch).toHaveBeenCalledTimes(1);
    expect(previewFetch).not.toHaveBeenCalled();
  });
});
