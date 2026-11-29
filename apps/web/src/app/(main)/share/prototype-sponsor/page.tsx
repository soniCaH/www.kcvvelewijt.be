// PROTOTYPE (#3657) — throwaway route. Every /share moment × every look, with
// the sponsor slot variant from `?variant=`. Branch prototype/issue-3657 only.
import { Effect } from "effect";
import { notFound } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { SponsorRepository } from "@/lib/repositories/sponsor.repository";
import { SponsorGrid } from "@/components/share/prototype-sponsor/SponsorGrid";

export const dynamic = "force-dynamic";

const TIER_ORDER = ["hoofdsponsor", "sponsor", "sympathisant"];
const rank = (t: string | null | undefined) =>
  TIER_ORDER.includes(t ?? "") ? TIER_ORDER.indexOf(t ?? "") : 9;

const Page = async () => {
  if (process.env.NODE_ENV === "production") notFound();
  const all = await runPromise(
    Effect.gen(function* () {
      const repo = yield* SponsorRepository;
      return yield* repo.findAll();
    }).pipe(Effect.orDie),
  );
  const sponsors = all
    .filter((s) => s.logoUrl)
    .sort((a, b) => rank(a.tier) - rank(b.tier))
    .map((s) => ({ name: s.name, logoUrl: s.logoUrl!, tier: s.tier ?? "" }));
  return <SponsorGrid sponsors={sponsors} />;
};

export default Page;
