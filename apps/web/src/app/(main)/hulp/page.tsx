/**
 * `/hulp` — the unified KCVV help + wie-is-wie hub (Phase 7, design lock 7o7):
 * runs the loader and renders the view (#3995, ADR 0003). Both reads are
 * server-side (Sanity, ISR 3600).
 */
import type { Metadata } from "next";
import { Effect } from "effect";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { runPromise } from "@/lib/effect/runtime";
import { loadHulpPage } from "./loader";
import { HulpPageView } from "./view";

export const revalidate = 3600;

export const generateMetadata = async (): Promise<Metadata> => {
  const canonical = `${SITE_CONFIG.siteUrl}/hulp`;
  return {
    title: "Hulp & wie-is-wie",
    description:
      "Vind snel de juiste persoon of het juiste antwoord bij KCVV Elewijt. Typ een naam, functie of vraag, of blader door de structuur en de hulpvragen.",
    keywords: [
      "hulp",
      "contact",
      "organigram",
      "bestuur",
      "wie contacteren",
      "verantwoordelijke",
      "KCVV Elewijt",
    ],
    alternates: { canonical },
    openGraph: {
      title: "Hulp & wie-is-wie - KCVV Elewijt",
      description:
        "Vind snel de juiste persoon of het juiste antwoord bij KCVV Elewijt.",
      type: "website",
      url: canonical,
      images: [DEFAULT_OG_IMAGE],
    },
  };
};

const HulpHubPage = async () => {
  const data = await runPromise(
    loadHulpPage(new Date()).pipe(
      // Subject read: a failed one takes the page down, so ISR keeps the last good one.
      Effect.orDie,
    ),
  );
  return <HulpPageView {...data} />;
};

export default HulpHubPage;
