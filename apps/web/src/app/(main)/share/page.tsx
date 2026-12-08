import type { Metadata } from "next";

// Always server-render: match data changes throughout the day
export const dynamic = "force-dynamic";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { firstParam } from "@/hooks/filterParam";
import { loadSharePage } from "./loader";
import { SharePageView } from "./view";

export const metadata: Metadata = {
  title: "Story Generator",
  robots: { index: false, follow: false },
};

const ShareRoute = async ({
  searchParams,
}: {
  searchParams: Promise<{
    article?: string | string[];
    event?: string | string[];
  }>;
}) => {
  const params = await searchParams;
  const data = await runPromise(
    loadSharePage(firstParam(params.article), firstParam(params.event)).pipe(
      // Subject read: a failed one takes the page down; the route is force-dynamic, so no ISR fallback.
      Effect.orDie,
    ),
  );
  return <SharePageView {...data} />;
};

export default ShareRoute;
