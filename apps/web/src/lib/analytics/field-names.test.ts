import { describe, expect, it } from "vitest";
import { joinFieldNames } from "./field-names";

const encodedLength = (value: string) => encodeURIComponent(value).length;

// 92 characters raw, 104 encoded: the Membership form's client-side worst case.
const MEMBERSHIP_WORST_CASE = [
  "email",
  "firstName",
  "lastName",
  "medicalCertAcknowledged",
  "parentEmail",
  "parentalConsent",
  "privacyAccepted",
];

describe("joinFieldNames", () => {
  it("returns a short list as the plain comma-joined string", () => {
    expect(joinFieldNames(["birthDate", "parentEmail"])).toBe(
      "birthDate,parentEmail",
    );
  });

  it("cuts the membership worst case to 100 encoded characters and counts what it left out", () => {
    const out = joinFieldNames(MEMBERSHIP_WORST_CASE);
    expect(encodedLength(MEMBERSHIP_WORST_CASE.join(","))).toBe(104);
    expect(encodedLength(out)).toBeLessThanOrEqual(100);
    expect(out).toBe(
      "email,firstName,lastName,medicalCertAcknowledged,parentEmail,parentalConsent,+1",
    );
  });

  it("does not cut a list whose plain join is exactly at the limit", () => {
    // Size the last name so the encoded join lands on exactly 100.
    const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const filler = "x".repeat(100 - encodedLength(names.join(",") + ","));
    const atLimit = [...names, filler];
    expect(encodedLength(atLimit.join(","))).toBe(100);
    expect(joinFieldNames(atLimit)).toBe(atLimit.join(","));
  });

  it("cuts a list one encoded character over the limit", () => {
    const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const filler = "x".repeat(101 - encodedLength(names.join(",") + ","));
    const out = joinFieldNames([...names, filler]);
    expect(out).toBe("a,b,c,d,e,f,g,h,+1");
  });

  it("counts every name it left out, with the whole result inside the limit", () => {
    const names = Array.from({ length: 40 }, (_, i) => `field${i}`);
    const out = joinFieldNames(names);
    const kept = out.split(",").length - 1;
    expect(out.endsWith(`,+${names.length - kept}`)).toBe(true);
    expect(encodedLength(out)).toBeLessThanOrEqual(100);
    // The longest prefix: one more name would not have fit.
    expect(
      encodedLength(
        `${names.slice(0, kept + 1).join(",")},+${names.length - kept - 1}`,
      ),
    ).toBeGreaterThan(100);
  });

  it("always starts with the first name, even when it alone nearly fills the limit", () => {
    const first = "y".repeat(95);
    const out = joinFieldNames([first, "second", "third"]);
    expect(out.startsWith(first)).toBe(true);
    expect(out).toBe(`${first},+2`);
  });

  it("starts with the first name for every cut list", () => {
    const out = joinFieldNames(MEMBERSHIP_WORST_CASE);
    expect(out.startsWith(MEMBERSHIP_WORST_CASE[0])).toBe(true);
  });
});
