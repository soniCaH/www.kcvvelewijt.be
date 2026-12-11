/**
 * Word lid — Loading Skeleton.
 *
 * `/club/word-lid` is ISR, hourly (`page.tsx`): its one read is the contact
 * boxes, which only the confirmation card shown after a submit uses. So per
 * #2432 §2 this reuses the real composition unshimmered rather than drawing
 * bars for content that never varies: `<PageHero>` (kicker, headline, lead and
 * up-link are all fixed copy) and `<MembershipForm>`, rendered without
 * `contacts` on purpose (its fields have no server data dependency; the one
 * `fetch` it owns runs on submit, not on mount).
 *
 * Exists because this route previously had no `loading.tsx` of its own and
 * so inherited `/club/loading.tsx` — the `/club` INDEX's skeleton, wrong
 * opening entirely, and missing this route's own up-link (review round 2,
 * #2570).
 */

import Link from "next/link";
import {
  EditorialLink,
  LinkPendingDots,
  PageContainer,
  LoadingAnnouncement,
} from "@/components/design-system";
import { PageHero } from "@/components/layout/PageHero";
import { MembershipForm } from "@/components/club/MembershipForm/MembershipForm";

const WordLidLoading = () => {
  return (
    <div className="bg-cream pb-12 lg:pb-16">
      <LoadingAnnouncement label="Word lid laden…" />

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
          <MembershipForm />
        </div>
      </PageContainer>
    </div>
  );
};

export default WordLidLoading;
