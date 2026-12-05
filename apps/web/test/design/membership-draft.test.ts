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
import ts from "typescript";

/** A draft field named after the token or the honeypot (`company` is the honeypot's wire name). */
const FORBIDDEN_FIELD = /turnstile|token|honeypot|captcha|^company$/iu;

const parse = (source: string) =>
  ts.createSourceFile("file.ts", source, ts.ScriptTarget.Latest, true);

/** The name of a property or member (identifier, string or computed-string key). */
const keyName = (name: ts.PropertyName): string =>
  ts.isIdentifier(name) || ts.isStringLiteralLike(name)
    ? name.text
    : name.getText();

/** Field names of `export interface MembershipDraft { ... }`, nested objects not entered. */
const draftFields = (source: string): string[] =>
  parse(source).statements.flatMap((node) =>
    ts.isInterfaceDeclaration(node) && node.name.text === "MembershipDraft"
      ? node.members.flatMap((m) => (m.name ? [keyName(m.name)] : []))
      : [],
  );

/** Keys of `export const EMPTY_DRAFT = { ... }`, nested objects not entered. */
const emptyDraftKeys = (source: string): string[] =>
  parse(source).statements.flatMap((node) =>
    ts.isVariableStatement(node)
      ? node.declarationList.declarations.flatMap((d) =>
          ts.isIdentifier(d.name) &&
          d.name.text === "EMPTY_DRAFT" &&
          d.initializer &&
          ts.isObjectLiteralExpression(d.initializer)
            ? d.initializer.properties.flatMap((p) =>
                p.name ? [keyName(p.name)] : [],
              )
            : [],
        )
      : [],
  );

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

  it("R154 reads past a nested object in the draft type and in its empty value", () => {
    const nested = `export interface MembershipDraft {
  email: string;
  preferences: { newsletter: boolean };
  company: string;
}
export const EMPTY_DRAFT: MembershipDraft = {
  email: "",
  preferences: { newsletter: false },
  company: "",
};`;
    expect(draftFields(nested)).toEqual(["email", "preferences", "company"]);
    expect(forbiddenFields(draftFields(nested))).toEqual(["company"]);
    expect(emptyDraftKeys(nested)).toEqual(["email", "preferences", "company"]);
    // Key order is not the contract; the set of keys is.
    expect(
      [...emptyDraftKeys("export const EMPTY_DRAFT = { b: 1, a: 2 };")].sort(),
    ).toEqual(["a", "b"]);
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
    const emptyKeys = emptyDraftKeys(source);
    // The same keys, in any order.
    expect(emptyKeys.slice().sort()).toEqual(declared.slice().sort());
  });
});
