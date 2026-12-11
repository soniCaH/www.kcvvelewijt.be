/**
 * Proves the import rules of `eslint.config.mjs` (#3970, ledger rows R04, R11, R13, R96, R130 and
 * R221): who may import what. Each allow list (`exempt`) and each scope (`outOfScope`) is proven
 * as well as the selector. A selector that fails to parse fails silently, so each bad sample must
 * be reported and each good form must not be.
 */
import { proveRuleCases, type RuleCase } from "./eslint-rule-harness";

const FILE = "src/lib/fixture.ts";
const TEST_FILE = "src/lib/fixture.test.ts";

const cases: RuleCase[] = [
  {
    rule: "kcvv/server-only-env",
    file: "src/lib/env/server.ts",
    violations: [
      'import { Schema } from "effect";\nexport const a = 1;',
      "export const a = 1;",
    ],
    allowed: ['import "server-only";\nexport const a = 1;'],
    outOfScope: [FILE],
  },
  {
    rule: "kcvv/no-unstable-cache",
    file: FILE,
    violations: [
      'import { unstable_cache } from "next/cache";',
      'import { unstable_cache as cache } from "next/cache";',
      'import * as cache from "next/cache";',
    ],
    allowed: ['import { revalidatePath } from "next/cache";'],
    exempt: [
      "src/app/api/calendar.ics/route.ts",
      "src/app/api/search/route.ts",
      "src/lib/server/short-links.ts",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-draft-mode-import",
    file: FILE,
    violations: [
      'import { draftMode } from "next/headers";',
      'import { cookies, draftMode } from "next/headers";',
      'import { draftMode as preview } from "next/headers";',
      'import * as headers from "next/headers";',
      'export { draftMode } from "next/headers";',
    ],
    allowed: [
      'import { cookies, headers } from "next/headers";',
      'import { isPreviewMode } from "@/lib/sanity/sanity-service";',
    ],
    exempt: [
      "src/app/layout.tsx",
      "src/app/api/preview/enable/route.ts",
      "src/app/api/preview/disable/route.ts",
      "src/lib/sanity/sanity-service.ts",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-sanity-client-import",
    file: FILE,
    violations: [
      'import { makeSanityClients } from "@/lib/sanity/client";',
      'import { makeSanityClients } from "../sanity/client";',
      'import { createClient } from "@sanity/client";',
      'import { createClient as make } from "@sanity/client";',
      'export { makeSanityClients } from "@/lib/sanity/client";',
    ],
    allowed: [
      'import type { SanityClient } from "@sanity/client";',
      'import { SanityService } from "@/lib/sanity/sanity-service";',
      'import { readClientEnv } from "@/lib/env/client";',
      // A sibling called `client` in another folder is not the Sanity module.
      'import { readPublicEnv } from "./client";',
    ],
    exempt: [
      "src/lib/sanity/client.ts",
      "src/lib/sanity/sanity-service.ts",
      "src/app/api/preview/enable/route.ts",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    // Inside `lib/sanity` the module is reached by a relative path, from any depth.
    rule: "kcvv/no-sanity-client-import",
    file: "src/lib/sanity/helpers/fixture.ts",
    violations: [
      'import { makeSanityClients } from "../client";',
      'import { makeSanityClients } from "../../sanity/client";',
      'import { createClient } from "@sanity/client";',
    ],
    allowed: ['import type { SanityClient } from "@sanity/client";'],
    exempt: ["src/lib/sanity/client.ts", "src/lib/sanity/sanity-service.ts"],
  },
  {
    rule: "kcvv/no-sanity-client-import",
    file: "src/lib/sanity/fixture.ts",
    violations: ['import { makeSanityClients } from "./client";'],
    allowed: ['import { cacheTags } from "./cache-tags";'],
    exempt: ["src/lib/sanity/client.ts", "src/lib/sanity/sanity-service.ts"],
  },
  {
    rule: "kcvv/no-match-row-kind-import",
    file: FILE,
    violations: [
      'import { matchRowKind } from "@/lib/utils/match-display";',
      'import { otherClubSide, matchRowKind } from "@/lib/utils/match-display";',
      'export { matchRowKind } from "@/lib/utils/match-display";',
      'import * as display from "@/lib/utils/match-display";',
      'export * from "@/lib/utils/match-display";',
      'export * as display from "@/lib/utils/match-display";',
    ],
    allowed: [
      'import { otherClubSide } from "@/lib/utils/match-display";',
      'export type * from "@/lib/utils/match-display";',
    ],
    exempt: [
      "src/lib/utils/match-display.ts",
      "src/lib/utils/ical.ts",
      "src/lib/mappers/match.mapper.ts",
      "src/lib/utils/match-schedule.ts",
      "src/components/home/MatchbalBand/matchbal-band.ts",
      "src/lib/utils/first-teams.ts",
      "src/app/(main)/kalender/utils.ts",
      "src/app/(main)/wedstrijd/[matchId]/utils.ts",
      "src/app/(main)/nieuws/[slug]/utils.ts",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-icon-library-import",
    file: FILE,
    violations: [
      'import { House } from "@phosphor-icons/react";',
      'import { House } from "@phosphor-icons/react/dist/ssr";',
      'import { Home } from "lucide-react";',
      'import { FaHome } from "react-icons/fa";',
    ],
    allowed: ['import { House } from "@/lib/icons.redesign";'],
    exempt: ["src/lib/icons.redesign.ts"],
  },
  {
    rule: "kcvv/no-static-search-decoders",
    file: FILE,
    violations: [
      'import { decodeIndex } from "@/lib/search/search-decoders";',
      'import { decodeIndex } from "./search-decoders";',
      'export { decodeIndex } from "../search/search-decoders";',
    ],
    allowed: [
      'import type { Decoded } from "@/lib/search/search-decoders";',
      'const decoders = await import("@/lib/search/search-decoders");',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-jeugd-sponsor-import",
    file: "src/app/(landing)/jeugd/page.tsx",
    violations: [
      'import { SponsorsBlock } from "@/components/sponsors";',
      'import { findSponsors } from "@/lib/repositories/sponsor.repository";',
    ],
    allowed: ['import { Hero } from "@/components/hero";'],
    outOfScope: [
      "src/app/(landing)/(home)/page.tsx",
      "src/app/(landing)/jeugd/page.test.tsx",
    ],
  },
];

proveRuleCases(cases);
