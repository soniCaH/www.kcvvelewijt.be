import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PrivacyPage from "./page";

// Two Rechtsgrond lines start with "Uitdrukkelijke toestemming"; pick one by its topic.
const consentLine = (topic: RegExp) =>
  screen
    .getAllByText(/uitdrukkelijke toestemming/i)
    .map((label) => label.closest("li"))
    .find((line) => topic.test(line?.textContent ?? ""));

describe("PrivacyPage (Phase 8 cream-minimal reskin)", () => {
  it("renders the jersey-deep mono kicker and the serif h1 title", () => {
    render(<PrivacyPage />);
    expect(screen.getByText("Juridisch")).toBeInTheDocument();
    // EditorialHeading splits the emphasis word into separate inline nodes
    // ("Privacy" + <em>verklaring</em> + styled period), so the accessible
    // name has inter-node spaces under happy-dom ("Privacy verklaring .").
    expect(
      screen.getByRole("heading", { name: /privacy\s*verklaring/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it("renders the mono last-updated line in the header", () => {
    render(<PrivacyPage />);
    expect(
      screen.getByText(/laatst bijgewerkt · december 2026/i),
    ).toBeInTheDocument();
  });

  it("renders the intro lead with the original privacy copy", () => {
    render(<PrivacyPage />);
    expect(
      screen.getByText(
        /respecteert je privacy en behandelt je persoonsgegevens vertrouwelijk/i,
      ),
    ).toBeInTheDocument();
  });

  it("does not use the legacy gray prose treatment", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.querySelector(".prose")).toBeNull();
    expect(container.querySelector(".prose-gray")).toBeNull();
  });

  it("places a dotted divider before each H2 section", () => {
    render(<PrivacyPage />);
    // 11 legal sections → one separator before each.
    expect(screen.getAllByRole("separator").length).toBeGreaterThanOrEqual(11);
  });

  it("displays all required legal sections", () => {
    render(<PrivacyPage />);
    expect(
      screen.getByRole("heading", { name: /contactgegevens/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /welke gegevens verzamelen we/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /waarvoor gebruiken we je gegevens/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /jouw rechten/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /cookiebeleid/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /beveiliging/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /hoe lang bewaren we je gegevens/i }),
    ).toBeInTheDocument();
  });

  it("displays contact information", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/KCVV Elewijt vzw/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/Driesstraat 32, 1982 Elewijt/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("info@kcvvelewijt.be").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("kevin@kcvvelewijt.be")).toBeInTheDocument();
  });

  it("includes GDPR rights information", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/recht op inzage/i)).toBeInTheDocument();
    expect(screen.getByText(/recht op correctie/i)).toBeInTheDocument();
    expect(screen.getByText(/recht op verwijdering/i)).toBeInTheDocument();
    expect(screen.getByText(/recht op bezwaar/i)).toBeInTheDocument();
  });

  it("has working email links", () => {
    render(<PrivacyPage />);
    const emailLinks = screen.getAllByRole("link", {
      name: /info@kcvvelewijt\.be/i,
    });
    expect(emailLinks.length).toBeGreaterThan(0);
    expect(emailLinks[0]).toHaveAttribute("href", "mailto:info@kcvvelewijt.be");
  });

  it("links to the help page from the closing section", () => {
    render(<PrivacyPage />);
    const helpLink = screen.getByRole("link", { name: /hulppagina/i });
    expect(helpLink).toHaveAttribute("href", "/hulp");
  });

  it("mentions cookie types", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/noodzakelijke cookies/i)).toBeInTheDocument();
    expect(screen.getByText(/analytische cookies/i)).toBeInTheDocument();
  });

  it("mentions GDPR/AVG compliance", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/GDPR\/AVG/i)).toBeInTheDocument();
  });

  it("displays the last updated date in the Wijzigingen section", () => {
    render(<PrivacyPage />);
    expect(
      screen.getByText(/laatst bijgewerkt:\s*december 2026/i),
    ).toBeInTheDocument();
  });

  describe("a medical condition a member reports", () => {
    it("names only a condition the player or a parent reports, not medical data by default", () => {
      render(<PrivacyPage />);
      const members = screen.getByText(/leden en spelers:/i).closest("li");
      expect(members).not.toHaveTextContent(/medische informatie/i);
      expect(members).toHaveTextContent(/medische aandoening/i);
      expect(members).toHaveTextContent(
        /jij of je ouders ze zelf aan ons melden/i,
      );
    });

    it("grounds it on explicit consent, given by reporting, by a parent under 13, withdrawable", () => {
      render(<PrivacyPage />);
      const consent = consentLine(/medische aandoening/i);
      expect(consent).toHaveTextContent(/door de aandoening te melden/i);
      expect(consent).toHaveTextContent(/jonger dan 13 jaar/i);
      expect(consent).toHaveTextContent(/ouder of voogd/i);
      expect(consent).toHaveTextContent(/intrekken via info@kcvvelewijt\.be/i);
    });
  });

  describe("sports-accident claims", () => {
    it("lists the claim papers under the collected data", () => {
      render(<PrivacyPage />);
      expect(screen.getByText(/medisch getuigschrift/i)).toBeInTheDocument();
    });

    it("names the claim as a purpose", () => {
      render(<PrivacyPage />);
      expect(
        screen.getByText(/sportongevallen afhandelen bij de verzekering/i),
      ).toBeInTheDocument();
    });

    it("grounds health data on explicit consent, signed by a parent under 13, withdrawable", () => {
      render(<PrivacyPage />);
      const consent = consentLine(/sportongeval/i);
      expect(consent).toHaveTextContent(/gezondheid/i);
      expect(consent).toHaveTextContent(/aangifteformulier van de KBVB/i);
      expect(consent).toHaveTextContent(/jonger dan 13 jaar/i);
      expect(consent).toHaveTextContent(/ouder of voogd/i);
      expect(consent).toHaveTextContent(/intrekken via info@kcvvelewijt\.be/i);
      expect(consent).toHaveTextContent(/niet verder opvolgen/i);
    });

    it("shares with the KBVB insurance service only, via e-Kickoff and Arena NV", () => {
      render(<PrivacyPage />);
      const sharing = screen
        .getByText(/verzekeringsdienst van de KBVB/i)
        .closest("li");
      expect(sharing).toHaveTextContent(/e-Kickoff/);
      expect(sharing).toHaveTextContent(/Arena NV/);
      expect(sharing).toHaveTextContent(
        /uit je ongevalsdossier delen we enkel met die verzekeringsdienst/i,
      );
    });

    it("links the federation and Arena privacy statements as external links", () => {
      render(<PrivacyPage />);
      const federation = screen.getByRole("link", {
        name: /privacyverklaring van voetbal vlaanderen/i,
      });
      expect(federation).toHaveAttribute(
        "href",
        "https://www.voetbalvlaanderen.be/privacyverklaring",
      );
      const arena = screen.getByRole("link", {
        name: /privacyverklaring van arena/i,
      });
      expect(arena).toHaveAttribute("href", "https://arena-nv.be/privacy/");
      [federation, arena].forEach((link) => {
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noopener noreferrer");
        expect(link).toHaveTextContent(/opent in een nieuw tabblad/i);
      });
    });

    it("keeps medical papers 3 years after the claim is closed", () => {
      render(<PrivacyPage />);
      const medical = screen
        .getByText(/sportongevallen, medische stukken/i)
        .closest("li");
      expect(medical).toHaveTextContent(/3 jaar na het afsluiten/i);
      expect(medical).toHaveTextContent(/verjaringstermijn .* is 3 jaar/i);
    });

    it("keeps payment data 7 years", () => {
      render(<PrivacyPage />);
      const payment = screen
        .getByText(/sportongevallen, betaalgegevens/i)
        .closest("li");
      expect(payment).toHaveTextContent(/7 jaar/i);
    });

    it("grounds the claim payment data on the legal bookkeeping duty", () => {
      render(<PrivacyPage />);
      const duty = screen.getByText(/wettelijke verplichting:/i).closest("li");
      expect(duty).toHaveTextContent(/boekhouding/i);
      expect(duty).toHaveTextContent(/betaalgegevens van een sportongeval/i);
    });

    it("lists withdrawing consent among the rights", () => {
      render(<PrivacyPage />);
      expect(
        screen.getByText(/toestemming in te trekken/i),
      ).toBeInTheDocument();
    });

    it("links the GBA complaint as an external link", () => {
      render(<PrivacyPage />);
      const gba = screen.getByRole("link", {
        name: /gegevensbeschermingsautoriteit/i,
      });
      expect(gba).toHaveAttribute(
        "href",
        "https://www.gegevensbeschermingsautoriteit.be",
      );
      expect(gba).toHaveAttribute("target", "_blank");
      expect(gba).toHaveAttribute("rel", "noopener noreferrer");
      expect(gba).toHaveTextContent(/opent in een nieuw tabblad/i);
    });
  });
});
