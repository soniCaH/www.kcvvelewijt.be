/**
 * The `/inhoud` view with plain data (#3995, ADR 0003): no Sanity, no runtime.
 * Above all, an empty set of groups is an empty page, with no authored floor
 * underneath it.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { buildSiteContents } from "@/lib/utils/site-contents";
import { InhoudPageView } from "./view";

const groups = buildSiteContents({
  teams: [
    {
      id: "team-a",
      slug: "eerste-elftallen-a",
      displayName: "A-kern",
      division: "3NA",
      divisionFull: "Eerste Elftal A – 3e Nat. A",
    },
    {
      id: "team-u13",
      slug: "kcvv-elewijt-u13",
      displayName: "U13 Groen",
      division: null,
      divisionFull: null,
    },
  ],
  articles: [
    {
      id: "article-1",
      slug: "drie-punten",
      title: "Drie punten op de Dries",
      publishedAt: "2026-04-12T09:00:00Z",
    },
  ],
  events: [
    {
      id: "event-1",
      slug: "mosselfestijn-2026",
      title: "Mosselfestijn 2026",
      dateStart: "2026-09-04T17:00:00Z",
    },
  ],
  pages: [
    {
      id: "page-1",
      slug: "praktische-informatie",
      title: "Praktische Informatie",
      updatedAt: "2026-02-07T12:00:00Z",
    },
  ],
});

describe("InhoudPageView", () => {
  it("announces itself with one visible heading from the shared opening", () => {
    render(<InhoudPageView groups={groups} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Inhoud",
    );
  });

  it("prints the four derived groups", () => {
    render(<InhoudPageView groups={groups} />);
    for (const title of ["Ploegen", "Nieuws", "Evenementen", "Clubpagina's"]) {
      expect(
        screen.getByRole("heading", { level: 2, name: new RegExp(title) }),
      ).toBeInTheDocument();
    }
  });

  it("pairs each entry with its value, showing an absent one as absent", () => {
    const { container } = render(<InhoudPageView groups={groups} />);
    expect(
      screen.getByRole("link", { name: "A-kern Eerste Elftal A – 3e Nat. A" }),
    ).toHaveAttribute("href", "/ploegen/eerste-elftallen-a");
    // The youth team carries no division — the row stays, the value is marked.
    expect(screen.getByRole("link", { name: "U13 Groen" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-value-absent]")).toHaveLength(1);
  });

  it("renders no rows at all when there are no groups", () => {
    render(<InhoudPageView groups={[]} />);
    expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("lists no players", () => {
    const { container } = render(<InhoudPageView groups={groups} />);
    expect(container.querySelector('a[href^="/spelers/"]')).toBeNull();
  });
});
