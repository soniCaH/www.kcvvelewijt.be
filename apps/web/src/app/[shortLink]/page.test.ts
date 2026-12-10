import { describe, expect, it } from "vitest";
import * as pageModule from "./page";

// What the visit answers (307, 404, the count) is `redirectToShortLink`'s test,
// `lib/server/tests/short-links.test.ts`; the unknown-name 404 is an E2E case.
describe("/[shortLink]", () => {
  it("is rendered per request: a cached redirect would never reach after() again", () => {
    expect(pageModule.dynamic).toBe("force-dynamic");
  });
});
