/**
 * The word-lid page as a plain view of its data (#3995, ADR 0003): the hero,
 * then the membership form, which names each role's contact in its
 * confirmation card.
 */
import Link from "next/link";
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import {
  EditorialLink,
  LinkPendingDots,
  PageContainer,
} from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { MembershipForm } from "@/components/club";
import type { WordLidPageData } from "./loader";

export const WordLidPageView = ({ contacts }: WordLidPageData) => (
  <div className="bg-cream pb-12 lg:pb-16">
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "De club", url: `${SITE_CONFIG.siteUrl}/club` },
        { name: "Word lid", url: `${SITE_CONFIG.siteUrl}/club/word-lid` },
      ])}
    />
    <PageContainer width="prose">
      <PageHero
        image="/images/word-lid-trainer.jpg"
        kicker="Sluit je aan"
        headline="Doe mee"
        accent="mee"
        lead="Speler, jeugdspeler, vrijwilliger, trainer of scheidsrechter — vul het formulier in en we nemen binnenkort contact met je op. Dit is een aanvraag: sommige ploegen zitten vol, dus een plekje is niet altijd gegarandeerd."
        upLink={{ href: "/club", label: "De club" }}
      >
        <p className="mt-4">
          <EditorialLink href="/club/praktische-informatie">
            Praktische info
          </EditorialLink>
        </p>
        <p className="text-body-md mt-2">
          <Link href="/club/reglementen" className="prose-link">
            Reglementen en beleid
            <LinkPendingDots />
          </Link>
        </p>
      </PageHero>

      {/* The cream band owns no bottom margin (unlike \`register="minimal"\`'s
          baked-in \`mb-10\`) — same gap /kalender puts under its hero. */}
      <div className="mt-10">
        <MembershipForm contacts={contacts} />
      </div>
    </PageContainer>
  </div>
);
