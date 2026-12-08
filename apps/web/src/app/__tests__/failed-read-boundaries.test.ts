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
 * mocked at its client, one level below every repository, so each page's own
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

// Sanity is unreachable for every read in this file. Repositories left
// unmocked below therefore die; the two mocked below are the page subjects
// that must survive so their sections can be the thing that fails.
vi.mock("@/lib/sanity/client", () => {
  // The client module builds the clients when the app runs (#3981).
  const clients = {
    sanityClient: {
      fetch: vi.fn(() => Promise.reject(new Error("Sanity is unreachable"))),
    },
  };
  return {
    makeSanityClients: () => ({
      published: clients.sanityClient,
      preview: clients.sanityClient,
    }),
  };
});

vi.mock("@/lib/repositories/player.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/player.repository")
    >();
  const { Effect, Layer } = await import("effect");
  const player = {
    id: "player-1",
    firstName: "Jan",
    lastName: "Peeters",
    position: "Middenvelder",
  };
  return {
    ...mod,
    PlayerRepositoryLive: Layer.succeed(mod.PlayerRepository, {
      findByPsdId: () => Effect.succeed(player),
    }),
  };
});

vi.mock("@/lib/repositories/staff.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/staff.repository")
    >();
  const { Effect, Layer } = await import("effect");
  const member = {
    id: "staff-1",
    psdId: "42",
    firstName: "An",
    lastName: "Willems",
    href: "/staf/42",
    organigramPositions: [],
    responsibilityPaths: [],
  };
  return {
    ...mod,
    StaffRepositoryLive: Layer.succeed(mod.StaffRepository, {
      findByPsdId: () => Effect.succeed(member),
      findKeyContacts: () => Effect.succeed([]),
    }),
  };
});

import SponsorsPage from "@/app/(landing)/sponsors/page";
import CalendarPage from "@/app/(main)/kalender/page";
import JeugdPage from "@/app/(landing)/jeugd/(index)/page";
import PlayerPage from "@/app/(main)/spelers/[slug]/page";
import StaffPage from "@/app/(main)/staf/[slug]/page";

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
