import { describe, it, expect, vi, afterAll } from "vitest";
import { render, screen } from "@testing-library/react";

// The runtime builds from the Sanity env; with it unset the layer cannot be built.
// That failure sits outside the loader's own degrading (#2864), so the page
// guards it and renders the page with no teams, articles or editor config.
vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", "");
vi.spyOn(console, "error").mockImplementation(() => {});

const { default: JeugdPage, revalidate } = await import("./page");

describe("/jeugd page", () => {
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("revalidates every 15 minutes", () => {
    expect(revalidate).toBe(900);
  });

  it("still renders the page when the runtime cannot be built", async () => {
    render(await JeugdPage());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /beter worden begint met plezier/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Word lid van KCVV")).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith(
      "[jeugd] failed to load the page:",
      expect.anything(),
    );
  });
});
