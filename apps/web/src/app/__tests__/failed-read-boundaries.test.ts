/**
 * A failed read may never be cached as a successful render (#2563)
 *
 * #2433 rule 2: under ISR a throw and a catch have *opposite* persistence. A
 * regeneration that throws leaves the last good page in place; a regeneration
 * that catches to `[]` *succeeds*, so the empty render is written into the
 * cache and the last good one is destroyed. Rule 3 splits which is right by
 * what failed: the page's **subject** takes the page down, a **section** keeps
 * it.
 *
 * Both halves are asserted here against the real Effect pipelines — Sanity is
 * faked at its client library, one level below every repository, so each page's own
 * `catch`/no-catch decision is what the assertion actually reads.
 *
 * **A Sanity read carries a typed `SanityReadError` (#2864).** A subject read
 * dies via an explicit call-site `Effect.orDie`, and every section degrade
 * goes through `degradeSection` (`lib/effect/degrade.ts`) — the compiler
 * enforces that every call site picks one, so a `catchCause` reaching for
 * a subject read now fails `type-check` rather than only this test. The
 * subject cases below are regression cover for the render behaviour, not for
 * the type hole itself.
 *
 * **This file pins the routes #2563 touched; it is not the growth guard.** A
 * route added later is not covered here — the rule that scales is rule 5 in
 * `cross-page-consistency.test.ts`. `/ploegen/[slug]` gets the same degrade as
 * the two profiles below and is left to that guard plus its own page tests,
 * because standing its subject up needs a full team + BFF fixture to assert
 * what these two already assert.
 *
 * `/kalender` is `force-dynamic` and caches nothing, so its case rests on
 * #2399's honesty argument alone rather than on ISR persistence.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2563
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Sanity is unreachable for every read in this file, except the two page
// subjects below: they must survive so their sections can be the thing that
// fails. The edge is the Sanity client library; the real `SanityService` and
// repositories run on top of it.
const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import SponsorsPage from "@/app/(landing)/sponsors/page";
import CalendarPage from "@/app/(main)/kalender/page";
import JeugdPage from "@/app/(landing)/jeugd/(index)/page";
import PlayerPage from "@/app/(main)/spelers/[slug]/page";
import StaffPage from "@/app/(main)/staf/[slug]/page";
import { PLAYER_BY_PSD_ID_QUERY } from "@/lib/repositories/player.repository";
import { STAFF_MEMBER_BY_PSD_ID_QUERY } from "@/lib/repositories/staff.repository";
import type {
  PLAYER_BY_PSD_ID_QUERY_RESULT,
  STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";

const player: NonNullable<PLAYER_BY_PSD_ID_QUERY_RESULT> = {
  _id: "player-1",
  psdId: "42",
  firstName: "Jan",
  lastName: "Peeters",
  jerseyNumber: null,
  keeper: false,
  positionPsd: null,
  position: "Middenvelder",
  birthDate: null,
  psdImageUrl: null,
  transparentImageUrl: null,
  celebrationImageUrl: null,
  bio: null,
  currentTeam: null,
};

const member: NonNullable<STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT> = {
  _id: "staff-1",
  psdId: "42",
  firstName: "An",
  lastName: "Willems",
  email: null,
  phone: null,
  bio: null,
  photoUrl: null,
  psdImageUrl: null,
  organigramPositions: [],
  responsibilityPaths: [],
};

beforeEach(() => {
  client.fetch.mockImplementation((query: string) => {
    if (query === PLAYER_BY_PSD_ID_QUERY) return Promise.resolve(player);
    if (query === STAFF_MEMBER_BY_PSD_ID_QUERY) return Promise.resolve(member);
    return Promise.reject(new Error("Sanity is unreachable"));
  });
});

describe("a failed subject takes the page down (#2563)", () => {
  it("/sponsors — the sponsor wall is the subject, so the page throws", async () => {
    await expect(SponsorsPage()).rejects.toThrow();
  });

  it("/kalender — the team list is the subject, so the page throws", async () => {
    await expect(
      CalendarPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow();
  });
});

describe("a failed section keeps the page (#2563)", () => {
  // Every degrade here logs — `degradeSection` warns with the cause, `/jeugd`'s
  // two `try/catch` fetchers use `console.error`. The assertion is that the page
  // survives, not that it stays quiet, so both channels are silenced.
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("/spelers/[slug] — a failed related-articles read leaves the profile", async () => {
    await expect(
      PlayerPage({ params: Promise.resolve({ slug: "42" }) }),
    ).resolves.toBeTruthy();
  });

  it("/staf/[slug] — a failed related-articles read leaves the profile", async () => {
    await expect(
      StaffPage({ params: Promise.resolve({ slug: "42" }) }),
    ).resolves.toBeTruthy();
  });

  it("/jeugd — a failed editorial-cards read leaves the page", async () => {
    await expect(JeugdPage()).resolves.toBeTruthy();
  });
});
