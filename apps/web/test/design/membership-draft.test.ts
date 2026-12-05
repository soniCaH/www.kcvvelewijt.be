/**
 * The membership draft never holds the Turnstile token or the honeypot (R154,
 * #3972): the token is single-use and the widget issues a fresh one on mount,
 * and a restored honeypot hit would stick. The check reads the draft's own
 * declaration, a pure function over text proven on a bad and a good sample,
 * then the real `membership-draft.ts`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** A draft field named after the token or the honeypot (`company` is the honeypot's wire name). */
const FORBIDDEN_FIELD = /turnstile|token|honeypot|captcha|^company$/iu;

/** Field names of `export interface MembershipDraft { ... }`. */
const draftFields = (source: string): string[] => {
  const body = /export interface MembershipDraft \{([^}]*)\}/u.exec(
    source,
  )?.[1];
  if (body === undefined) return [];
  return Array.from(
    body.matchAll(/^\s*([A-Za-z_$][\w$]*)\??\s*:/gmu),
    (m) => m[1]!,
  );
};

const forbiddenFields = (names: string[]): string[] =>
  names.filter((n) => FORBIDDEN_FIELD.test(n));

describe("membership draft fields", () => {
  it("R154 reports a draft field that holds the Turnstile token or the honeypot", () => {
    const bad = `export interface MembershipDraft {
  email: string;
  turnstileToken: string;
  honeypot?: string;
  company: string;
  cfTurnstileResponse: string;
}`;
    expect(draftFields(bad)).toEqual([
      "email",
      "turnstileToken",
      "honeypot",
      "company",
      "cfTurnstileResponse",
    ]);
    expect(forbiddenFields(draftFields(bad))).toEqual([
      "turnstileToken",
      "honeypot",
      "company",
      "cfTurnstileResponse",
    ]);
    expect(forbiddenFields(["email", "companyName", "firstName"])).toEqual([]);
    expect(draftFields("export interface Other { a: string }")).toEqual([]);
  });

  it("the draft type and its empty value hold neither the Turnstile token nor the honeypot (R154)", () => {
    const source = readFileSync(
      resolve(
        __dirname,
        "../../src/components/club/MembershipForm/membership-draft.ts",
      ),
      "utf8",
    );
    const declared = draftFields(source);
    expect(declared.length).toBeGreaterThan(10);
    expect(forbiddenFields(declared)).toEqual([]);
    const empty =
      /export const EMPTY_DRAFT[^=]*=\s*\{([^}]*)\}/u.exec(source)?.[1] ?? "";
    const emptyKeys = Array.from(
      empty.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gmu),
      (m) => m[1]!,
    );
    expect(emptyKeys).toEqual(declared);
  });
});
