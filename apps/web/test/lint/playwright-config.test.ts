/**
 * R135 (#3970): `webServer.reuseExistingServer` is `false` in the E2E config. Playwright matches a
 * running server by URL alone, so a reused one from another worktree would silently test the wrong
 * build (#3141). The value is a config line, so this test reads it from the source: every
 * `reuseExistingServer` property must be the literal `false`, and there must be at least one.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { webDir } from "./eslint-rule-harness";

const reuseExistingServerValues = (source: string) => {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    // `reuseExistingServer:` and `"reuseExistingServer":` are the same key.
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) &&
      node.name.text === "reuseExistingServer"
    ) {
      found.push(node.initializer.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(
    ts.createSourceFile(
      "playwright.config.ts",
      source,
      ts.ScriptTarget.Latest,
      true,
    ),
  );
  return found;
};

describe("playwright.config.ts", () => {
  it("webServer.reuseExistingServer is false", () => {
    const source = readFileSync(
      join(webDir, "test", "e2e", "playwright.config.ts"),
      "utf8",
    );
    expect(reuseExistingServerValues(source)).toEqual(["false"]);
  });

  it("sees a reuseExistingServer that is not false (the reader is not blind)", () => {
    expect(
      reuseExistingServerValues(
        "const c = { webServer: { reuseExistingServer: !CI } };",
      ),
    ).toEqual(["!CI"]);
    expect(
      reuseExistingServerValues(
        "const c = { webServer: { reuseExistingServer: true } };",
      ),
    ).toEqual(["true"]);
    expect(reuseExistingServerValues("const c = { webServer: {} };")).toEqual(
      [],
    );
    // A quoted key is the same property.
    expect(
      reuseExistingServerValues(
        'const c = { webServer: { "reuseExistingServer": true } };',
      ),
    ).toEqual(["true"]);
    expect(
      reuseExistingServerValues(
        "const c = { webServer: { 'reuseExistingServer': false, reuseExistingServer: true } };",
      ),
    ).toEqual(["false", "true"]);
  });
});
