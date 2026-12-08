import { afterEach, describe, expect, it, vi } from "vitest";
import { makeSanityClients } from "../client";

// Real SanityClient, no network: `config()` only reads what was passed in.
describe("Sanity clients (#3619)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the visitor client on the published perspective and the CDN", () => {
    expect(makeSanityClients().published.config()).toMatchObject({
      perspective: "published",
      useCdn: true,
    });
  });

  it("reads unpublished changes through the drafts perspective, without the CDN", () => {
    expect(makeSanityClients().preview.config()).toMatchObject({
      perspective: "drafts",
      useCdn: false,
    });
  });

  it("reads its env when called, not at import (#3981)", () => {
    vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", "");
    expect(() => makeSanityClients()).toThrow("NEXT_PUBLIC_SANITY_PROJECT_ID");
  });
});
