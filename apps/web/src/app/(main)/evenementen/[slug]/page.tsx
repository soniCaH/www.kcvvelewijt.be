/**
 * Event detail page (`/evenementen/[slug]`): runs the loader and renders the
 * view (#3992, ADR 0003). `read.ts` holds the event read the layout and the
 * metadata share, `loader.ts` the related row, `view.tsx` the markup.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Effect } from "effect";

import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { loadEventPage } from "./loader";
import { isEventNotFound, readEvent } from "./read";
import { EventPageView } from "./view";

interface EventPageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 3600;

// Deliberately empty (#3135, flake class H): an enumerated slug is rendered at
// build, so its own subject read runs against live Sanity and one 503 there
// killed the whole build. Each slug renders on its first request instead and
// ISR caches it; a failed first request is a 500 that is never cached.
// Required all the same: without this export `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: EventPageProps): Promise<Metadata> => {
  const { slug } = await params;
  // Subject read: this route's metadata is entirely about this one event, so
  // a failed read takes it down with it — `null` (genuinely no such event)
  // is the only case that degrades to the "niet gevonden" fallback (#2864).
  const event = await readEvent(slug);
  if (!event)
    return {
      title: "Evenement niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const description = `${event.title} — Evenement van KCVV Elewijt`;

  return {
    title: event.title,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/evenementen/${slug}` },
    openGraph: {
      title: event.title,
      description,
      type: "website",
      images: event.coverImageUrl
        ? [
            {
              url: event.coverImageUrl,
              alt: event.coverImageAlt || event.title,
            },
          ]
        : [DEFAULT_OG_IMAGE],
    },
  };
};

const EventDetailPage = async ({ params }: EventPageProps) => {
  const { slug } = await params;
  // The event is the page's subject — a failed read takes the page down with it
  // inside `readEvent`. The same-segment `layout.tsx` already ran this exact
  // check before the shell flushed (#2968); `cache()` means this call reuses
  // that read rather than firing a second one.
  const event = await readEvent(slug);

  // Same-segment `layout.tsx` already ran `isEventNotFound` before the shell
  // flushed (#2968); repeated here (not only there) so this early return still
  // short-circuits the reads below and narrows `event` for the compiler, not
  // because the two might disagree — they call the same function.
  if (isEventNotFound(event)) notFound();

  const data = await runPromise(
    loadEventPage(event).pipe(
      // The upcoming events share the event's subject-read fate: a failed read
      // takes the page with it (#2864); the galleries degrade inside the loader.
      Effect.orDie,
    ),
  );
  return <EventPageView {...data} />;
};

export default EventDetailPage;
