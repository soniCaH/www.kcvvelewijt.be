import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findStaffMemberByPsdId } from "@/lib/repositories/staff.repository";

/**
 * Subject read shared by `layout.tsx` (existence check, #2968),
 * `generateMetadata` and the page itself. Wrapped in React `cache()` so the
 * three share one read per request instead of three (#2441).
 */
export const fetchStaffMemberOrNull = cache(
  async function fetchStaffMemberOrNull(slug: string) {
    return runPromise(
      // Subject read: the staff member is this page's entire content, so a
      // failed read takes it down with it; `null` (no such member) is the
      // only value that gives a 404 (#2864).
      findStaffMemberByPsdId(slug).pipe(Effect.orDie),
    );
  },
);
