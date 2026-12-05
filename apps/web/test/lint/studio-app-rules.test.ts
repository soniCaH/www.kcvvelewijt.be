/**
 * Proves the zero-break prose rules of the two studio apps (#3971, ledger rows R27, R29, R30, R119,
 * R120 and R121). `apps/studio` and `apps/studio-staging` hold no lint harness, so the fixtures run
 * here with each app's own `eslint.config.mjs` (the `cwd` option). A selector that fails to parse
 * fails silently, so each bad sample must be reported and each good form must not be. Both studios
 * get the same samples, bar the production-site rule that only the staging studio has.
 */
import { join } from "node:path";

import { proveRuleCases, webDir, type RuleCase } from "./eslint-rule-harness";

const root = join(webDir, "..", "..");
const studios = [
  join(root, "apps", "studio"),
  join(root, "apps", "studio-staging"),
];
const staging = join(root, "apps", "studio-staging");

const config = (document: string) =>
  `export default defineConfig({ document: { ${document} } });`;

const appCases = (cwd: string): RuleCase[] => [
  {
    rule: "kcvv/no-react-import",
    cwd,
    file: "structure.ts",
    violations: [
      'import { useState } from "react";',
      'import React from "react";',
      'import * as R from "react";',
      'import { createRoot } from "react-dom/client";',
      'import { jsx } from "react/jsx-runtime";',
      'import { Card } from "@sanity/ui";',
      'export { useState } from "react";',
    ],
    allowed: [
      'import { structureTool } from "sanity/structure";',
      'import { LinkToPsdAction } from "@kcvv/sanity-studio";',
      'import x from "reactive-lib";',
    ],
  },
  {
    rule: "kcvv/no-tsx-file",
    cwd,
    file: "schemaTypes/fixture.tsx",
    violations: ["export const a = 1;", "export const A = () => <div />;"],
    allowed: [],
    outOfScope: ["structure.ts", "schemaTypes/index.ts"],
  },
  {
    rule: "kcvv/no-define-schema-outside-schemas",
    cwd,
    file: "schemaTypes/fixture.ts",
    violations: [
      'import { defineType } from "sanity";',
      'import { defineField } from "sanity";',
      'import { defineType as dt } from "sanity";',
      'import * as s from "sanity";',
      'import { defineField } from "@sanity/types";',
      'export { defineType } from "sanity";',
    ],
    allowed: [
      'import { defineConfig } from "sanity";',
      'import type { SchemaTypeDefinition } from "sanity";',
      'import { defineType } from "./local";',
    ],
  },
  {
    rule: "kcvv/no-env-dataset",
    cwd,
    file: "sanity.config.ts",
    violations: [
      "export default defineConfig({ dataset: process.env.SANITY_DATASET });",
      'const d = process["env"].X;',
      "const { env } = process;",
      "const d = import.meta.env.VITE_DATASET;",
      'const d = import.meta.env["X"];',
      "const d = (process.env as Record<string, string>).X;",
      "const d = globalThis.process.env.X;",
      "const p = globalThis.process;\nconst d = p.env.X;",
      "const d = window.process.env.X;",
    ],
    allowed: [
      'export default defineConfig({ dataset: "production" });',
      'const env = "production";',
      "const p = processor.env;",
      "const d = import.meta.url;",
    ],
    // Only the two config files are read; no other file of the app is.
    outOfScope: ["structure.ts"],
  },
  {
    rule: "kcvv/no-env-dataset",
    cwd,
    file: "sanity.cli.ts",
    violations: [
      "export default defineCliConfig({ api: { dataset: process.env.D } });",
    ],
    allowed: [
      'export default defineCliConfig({ api: { dataset: "staging" } });',
    ],
  },
  {
    rule: "kcvv/document-actions-spread-prev",
    cwd,
    file: "sanity.config.ts",
    violations: [
      config("actions: (prev) => [MyAction, ...prev]"),
      config("actions: (prev) => []"),
      config("actions: () => [MyAction]"),
      config("actions: myActions"),
      config("actions: [MyAction]"),
      config("actions: (prev, { schemaType }) => [...other, ...prev]"),
      config("actions: (prev) => { return [MyAction, ...prev]; }"),
      config("actions: (prev) => { if (x) return prev; return [MyAction]; }"),
      config("actions: (prev) => { return; }"),
      // A body that can fall through returns `undefined` for the other types.
      config(
        'actions: (prev, ctx) => { if (ctx.schemaType === "article") return [...prev, MyAction]; }',
      ),
      config("actions: (prev) => { const a = [...prev, MyAction]; }"),
      config("actions: (prev) => {}"),
      config("actions: ({ a }) => [MyAction]"),
      config("actions: (prev) => (x ? [...prev] : [MyAction])"),
      // A function nested in the action list runs elsewhere: its `return` is not the list.
      config(
        "actions: (prev) => { const f = () => { return [...prev]; }; return [MyAction]; }",
      ),
      config("actions: function (prev) { return [MyAction, ...prev]; }"),
      config("actions(prev) { return [MyAction]; }"),
    ],
    allowed: [
      config("actions: (prev) => [...prev, MyAction]"),
      config(
        "actions: (prev, { schemaType }) => [...prev.map((a) => (x ? w(a) : a)), MyAction]",
      ),
      config("actions: (prev) => [...prev.filter(keep), MyAction]"),
      config("actions: (prev) => prev.filter(keep)"),
      config("actions: (prev) => prev"),
      config(
        'actions: (prev, ctx) => { if (ctx.schemaType === "article") return [...prev, MyAction]; return prev; }',
      ),
      config("actions: (prev) => { return [...prev, MyAction]; }"),
      config(
        "actions: (prev) => { if (x) return prev; return [...prev, MyAction]; }",
      ),
      config("actions: (prev) => [...prev, MyAction] as Actions"),
      config("actions: (items) => [...items, MyAction]"),
      config("actions: function (prev) { return [...prev]; }"),
      config("actions(prev) { return [...prev, MyAction]; }"),
      // Only `document.actions` is read.
      "export default defineConfig({ form: { actions: (prev) => [MyAction] } });",
      "export default defineConfig({ tools: (prev) => [MyTool, ...prev] });",
    ],
    outOfScope: ["structure.ts"],
  },
  {
    rule: "kcvv/preview-action-once-at-module-level",
    cwd,
    file: "sanity.config.ts",
    violations: [
      'const a = () => createPreviewAction({ webOrigin: "x" });',
      'export default defineConfig({ document: { actions: (prev) => [...prev, createPreviewAction({ webOrigin: "x" })] } });',
      "const a = function () { return createPreviewAction({}); };",
      "const a = () => sdk.createPreviewAction({});",
      "const a = createPreviewAction({});\nconst b = createPreviewAction({});",
      "const previews = [createPreviewAction(o), createPreviewAction(o)];",
      "const a = createPreviewAction({}), b = createPreviewAction({});",
      // No call at all: the studio has no "Voorbeeld" button.
      'export default defineConfig({ dataset: "x" });',
      "const a = notcreatePreviewAction({});",
      "const a = createPreviewAction({});\nexport const b = createPreviewAction({});",
      "const a = createPreviewAction({});\nexport default defineConfig({ x: createPreviewAction({}) });",
      "export const a = createPreviewAction({});\nexport default defineConfig({ x: createPreviewAction({}) });",
      "const a = createPreviewAction({}), b = createPreviewAction({});",
      "createPreviewAction({});\nconst b = createPreviewAction({});",
    ],
    allowed: [
      'const PreviewAction = createPreviewAction({ webOrigin: "x" });',
      'const PreviewAction = createPreviewAction({ webOrigin: "x" });\nexport default defineConfig({ document: { actions: (prev) => [...prev, PreviewAction] } });',
      "const a = createPreviewAction({});\nconst b = somethingElse();",
      "const a = notcreatePreviewAction({});\nconst b = createPreviewAction({});",
      "export default defineConfig({ x: createPreviewAction({}) });",
    ],
    outOfScope: ["structure.ts"],
  },
];

const cases: RuleCase[] = [
  ...studios.flatMap(appCases),
  {
    rule: "kcvv/no-production-site",
    cwd: staging,
    file: "sanity.config.ts",
    violations: [
      'const a = createPreviewAction({ webOrigin: "https://www.kcvvelewijt.be" });',
      'const a = "https://kcvvelewijt.be/x";',
      "const a = `https://${sub}.kcvvelewijt.be`;",
      'const a = "kcvvelewijt.be";',
    ],
    allowed: [
      'const a = createPreviewAction({ webOrigin: "http://localhost:3000" });',
      'const a = "https://kcvv-elewijt-staging.sanity.studio";',
      'const a = "notkcvvelewijt.be";',
      'const a = "kcvvelewijt.bet";',
      'const a = "kcvvelewijt-staging.be";',
    ],
    outOfScope: ["static/fixture.mjs"],
  },
];

proveRuleCases(cases);
