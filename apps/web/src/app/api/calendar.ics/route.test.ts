/**
 * The calendar route's own wiring (#2711 review, #4126). Its reads, team-id
 * parsing and feed body are `loader.test.ts`; nothing here runs a read through
 * the runtime. The edge faked is `next/cache`, which needs a request scope.
 */
import { describe, expect, it, vi } from "vitest";

const unstableCacheKeys = vi.hoisted(() => [] as string[][]);

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(
    fn: T,
    keyParts: string[],
  ) => {
    unstableCacheKeys.push(keyParts);
    return fn;
  },
}));

import "./route";

describe("/api/calendar.ics", () => {
  // `unstable_cache(...)` for the club activities runs once, when the module is
  // first imported, not once per request: the key is fixed, so a request's
  // `teamIds`/`side` can never multiply it (#2711 review).
  it("registers the club-activity cache under its own fixed key, decoupled from teamIds/side", () => {
    expect(unstableCacheKeys).toEqual([["ical:events"]]);
  });
});
