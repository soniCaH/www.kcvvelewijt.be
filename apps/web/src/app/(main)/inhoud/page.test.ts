import { describe, expect, it } from "vitest";
import { SITE_CONFIG } from "@/lib/constants";
import { metadata } from "./page";

describe("/inhoud", () => {
  it("canonicalises to /inhoud", () => {
    expect(metadata).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/inhoud`,
    );
  });
});
