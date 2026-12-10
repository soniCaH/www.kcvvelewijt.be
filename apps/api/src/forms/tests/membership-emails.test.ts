import { describe, it, expect } from "vitest";
import {
  decodeMembership,
  validMembershipRaw,
} from "../../test-helpers/membership-request";
import { buildMembershipEmails } from "../membership-emails";

const payload = decodeMembership(validMembershipRaw);

const build = (remark?: string) => {
  const [applicant, admin] = buildMembershipEmails({
    payload: decodeMembership({ ...validMembershipRaw, remark }),
    isMinor: false,
    adminRecipient: "bestuur@example.com",
  });
  return { applicant: applicant!.html, admin: admin!.html };
};

describe("buildMembershipEmails — remark", () => {
  it("shows the remark, HTML-escaped, in the club mail", () => {
    const { admin } = build('Kan <b>enkel</b> op "woensdag"');
    expect(admin).toContain("Opmerking");
    expect(admin).toContain(
      "Kan &lt;b&gt;enkel&lt;/b&gt; op &quot;woensdag&quot;",
    );
    expect(admin).not.toContain("<b>enkel</b>");
  });

  it("keeps the remark's line breaks in the club mail", () => {
    expect(build("regel 1\nregel 2").admin).toContain("regel 1<br>regel 2");
  });

  it("shows no remark row when there is no remark", () => {
    expect(build().admin).not.toContain("Opmerking");
  });

  it("never echoes the remark to the applicant", () => {
    const { applicant } = build("Geheime opmerking");
    expect(applicant).not.toContain("Geheime opmerking");
    expect(applicant).not.toContain("Opmerking");
  });
});

describe("buildMembershipEmails — interesse copy", () => {
  const minor = decodeMembership({
    ...validMembershipRaw,
    parentEmail: "ouder@example.com",
    parentalConsent: true,
  });

  it("uses the interesse subjects for an adult (applicant + admin)", () => {
    const [applicant, admin, ...rest] = buildMembershipEmails({
      payload,
      isMinor: false,
      adminRecipient: "bestuur@example.com",
    });
    expect(rest).toHaveLength(0);
    expect(applicant!.subject).toBe(
      "Bedankt voor je interesse in KCVV Elewijt",
    );
    expect(admin!.subject).toBe("Nieuwe interesse: Jan Peeters (Vrijwilliger)");
  });

  it("uses the interesse subjects for a minor (applicant + parent + admin)", () => {
    const [applicant, parent, admin] = buildMembershipEmails({
      payload: minor,
      isMinor: true,
      adminRecipient: "bestuur@example.com",
    });
    expect(applicant!.subject).toBe(
      "Bedankt voor je interesse in KCVV Elewijt",
    );
    expect(parent!.subject).toBe("Interesse van Jan Peeters in KCVV Elewijt");
    expect(admin!.subject).toBe("Nieuwe interesse: Jan Peeters (Vrijwilliger)");
  });

  it("never says inschrijving in any subject, html or text", () => {
    for (const m of buildMembershipEmails({
      payload: minor,
      isMinor: true,
      adminRecipient: "bestuur@example.com",
    })) {
      expect(`${m.subject} ${m.html} ${m.text}`).not.toMatch(/inschrijv/i);
    }
  });

  it("sends an explicit plain-text part with one Label: value per line", () => {
    const [, admin] = buildMembershipEmails({
      payload: decodeMembership({
        ...validMembershipRaw,
        remark: "regel 1\nregel 2",
      }),
      isMinor: false,
      adminRecipient: "bestuur@example.com",
    });
    const lines = admin!.text.split("\n");
    expect(lines).toContain("Rol: Vrijwilliger");
    expect(lines).toContain("Naam: Jan Peeters");
    expect(lines).toContain("E-mail: jan@example.com");
    expect(lines).toContain("Opmerking: regel 1 regel 2");
  });

  it("gives the applicant and parent a plain-text part naming the role", () => {
    const [applicant, parent] = buildMembershipEmails({
      payload: minor,
      isMinor: true,
      adminRecipient: "bestuur@example.com",
    });
    expect(applicant!.text).toContain("interesse als Vrijwilliger");
    expect(parent!.text).toContain("Jan Peeters");
    expect(parent!.text).not.toContain("<");
  });
});

describe("buildMembershipEmails — named contact", () => {
  const minor = decodeMembership({
    ...validMembershipRaw,
    parentEmail: "ouder@example.com",
    parentalConsent: true,
  });
  const contact = { name: "An <Peeters>", functionTitle: "Voorzitter" };
  const build = (c?: { name: string; functionTitle: string | null } | null) =>
    buildMembershipEmails({
      payload: minor,
      isMinor: true,
      adminRecipient: "bestuur@example.com",
      contact: c,
    });

  it("names the holder and function title in applicant and parent mails, promising no time", () => {
    const [applicant, parent] = build(contact);
    for (const m of [applicant!, parent!]) {
      expect(m.text).toContain("An <Peeters> (Voorzitter)");
      expect(m.html).toContain("An &lt;Peeters&gt; (Voorzitter)");
      expect(m.html).not.toContain("An <Peeters>");
      expect(`${m.text} ${m.html}`).not.toMatch(
        /binnenkort|binnen \d+|dagen|uur/i,
      );
    }
  });

  it("names the holder without a title when the function title is missing", () => {
    const [applicant] = build({ name: "An Peeters", functionTitle: null });
    expect(applicant!.text).toContain("An Peeters neemt contact");
    expect(applicant!.text).not.toContain("()");
  });

  it.each([undefined, null])(
    "keeps today's binnenkort sentence when the contact is %s",
    (c) => {
      const [applicant, parent] = build(c);
      expect(applicant!.text).toContain(
        "Iemand van de club neemt binnenkort contact met je op.",
      );
      expect(parent!.text).toContain(
        "Iemand van de club neemt binnenkort contact op.",
      );
      expect(applicant!.html).toContain("binnenkort contact met je op");
      expect(parent!.html).toContain("binnenkort contact op");
    },
  );

  it("leaves the admin mail and its recipient untouched by the contact", () => {
    const withContact = build(contact);
    const without = build(null);
    expect(withContact.at(-1)).toEqual(without.at(-1));
    expect(withContact.at(-1)!.to).toBe("bestuur@example.com");
  });
});
