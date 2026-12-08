import { describe, it, expect, vi, afterAll } from "vitest";
import { render, screen } from "@testing-library/react";

// The runtime builds from the Sanity env; with it unset the layer cannot be built.
// That failure sits outside the loader's own degrading, so the page guards it.
vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", "");
vi.spyOn(console, "error").mockImplementation(() => {});

const { default: WordLidPage, revalidate } = await import("./page");

describe("/club/word-lid page (#3640)", () => {
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("revalidates hourly", () => {
    expect(revalidate).toBe(3600);
  });

  it("still renders the page when the runtime cannot be built", async () => {
    render(await WordLidPage());

    expect(
      screen.getByText(/vul het formulier in en we nemen binnenkort contact/),
    ).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith(
      "[word-lid] contact-box lookup failed:",
      expect.anything(),
    );
  });
});
