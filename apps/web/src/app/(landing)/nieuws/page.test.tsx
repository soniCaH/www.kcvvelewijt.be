/**
 * /nieuws metadata ignores the `?categorie` query (#3483). What the page reads
 * and shows is `loader.test.ts` and `view.test.tsx`; the first value of a
 * repeated `?categorie` is `firstParam`'s test (#3875).
 */
import { describe, it, expect } from "vitest";
import { metadata } from "./page";

describe("/nieuws metadata ignores ?categorie (#3483)", () => {
  // Static `metadata`, not `generateMetadata`: nothing in the query string can
  // reach <title> or the description (it used to be echoed into both).
  it("is the default Nieuwsarchief title, description and canonical", () => {
    expect(metadata.title).toBe("Nieuwsarchief");
    expect(metadata.description).toBe(
      "Bekijk al het nieuws van KCVV Elewijt. Filter op categorie of zoek naar specifieke artikelen.",
    );
    expect(metadata.alternates?.canonical).toMatch(/\/nieuws$/);
  });
});
