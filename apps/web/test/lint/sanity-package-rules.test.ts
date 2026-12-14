/**
 * Proves the zero-break prose rules of the Sanity packages and the ops scripts (#3971, ledger rows
 * R27, R28, R31, R35, R108, R113 and R122) and the three schema rules of #4000 (R32, R123 and R34). The rules live in each workspace's own
 * `eslint.config.mjs`; `packages/sanity-schemas` and `scripts/sanity-ops` hold no lint harness, so
 * the fixtures run here with that workspace's config (the `cwd` option), like R112 does. A selector
 * that fails to parse fails silently, so each bad sample must be reported and each good form must
 * not be.
 */
import { join } from "node:path";

import { proveRuleCases, webDir, type RuleCase } from "./eslint-rule-harness";

const root = join(webDir, "..", "..");
const schemas = join(root, "packages", "sanity-schemas");
const studio = join(root, "packages", "sanity-studio");
const ops = join(root, "scripts", "sanity-ops");

// The same three rules guard both Sanity packages (a twin config): one list of samples for each.
const validatorCases = (cwd: string): RuleCase[] => [
  {
    rule: "kcvv/no-mutating-validator",
    cwd,
    file: "src/validation/fixture.ts",
    violations: [
      'const v = async (value, context) => { await context.getClient({ apiVersion: "x" }).create({ _type: "a" }); };',
      'const v = async (value, context) => { await context.getClient({ apiVersion: "x" }).patch(id).set({ a: 1 }).commit(); };',
      "const v = async (value, context) => { await client.delete(id); };",
      "const v = async (value, context) => { await client.transaction().commit(); };",
      "const v = async (value, context) => { await client.createOrReplace(doc); };",
      "const v = async (value, context) => { await client.createIfNotExists(doc); };",
      "const v = async (value, context) => { await client.mutate([]); };",
      'const v = async (value) => { await fetch("https://example.test/check"); };',
      "const v = async (value) => { await globalThis.fetch(url); };",
      "const v = async (value) => { await window.fetch(url); };",
      "const v = async (value) => { await self.fetch(url); };",
      "const v = (value, context) => context.getClient({ apiVersion: 'x' }).patch(id);",
    ],
    allowed: [
      'const v = async (value, context) => { const hit = await context.getClient({ apiVersion: "x" }).fetch(query, params); return hit ? "taken" : true; };',
      "const v = async (value, context) => (await context.getDocument(id)) ? true : 'missing';",
      "const v = (value) => (value ? true : 'Verplicht');",
      "const a = create(x);",
      "const a = patch(x);",
      "const a = cache.get(key);",
      // A mutating name on a receiver that is no client.
      "const v = (value) => { const seen = new Set(); seen.delete(value); return Object.create(null) ? true : 'x'; };",
      "const v = (value) => new Set().delete(value);",
      "const v = (value) => map.set(value, 1).delete(value);",
    ],
    outOfScope: [
      "src/validation/fixture.test.ts",
      cwd === schemas ? "src/article.ts" : "src/actions/fixture.ts",
    ],
  },
  {
    // A validator written inline in a schema file is read too: the function handed to `.custom(...)`
    // or the `validation:` function of a field.
    rule: "kcvv/no-mutating-validator",
    cwd,
    file: "src/fixture-schema.ts",
    violations: [
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom(async (v, ctx) => { await ctx.getClient({ apiVersion: "x" }).create({ _type: "a" }); return true; }) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().custom(async (v, ctx) => { await ctx.getClient({ apiVersion: "x" }).patch(id).set({ a: 1 }).commit(); return true; }) });',
      'const f = defineField({ name: "a", type: "string", validation: async (r, ctx) => { await client.delete(id); return r.required(); } });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom(function (v) { return fetch(\'https://example.test/check\'); }) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom((v) => globalThis.fetch(url)) });',
      // A write hidden in a helper inside the validator still runs there.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom((v, ctx) => { const go = () => ctx.getClient({ apiVersion: "x" }).delete(id); return go(); }) });',
    ],
    allowed: [
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom(async (v, ctx) => { const hit = await ctx.getClient({ apiVersion: "x" }).fetch(query, params); return hit ? "taken" : true; }) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom((v) => (new Set().delete(v) ? true : "x")) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom((v) => (Object.create(null) ? true : "x")) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom(validateLink) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required() });',
      // A write outside a validator is not this rule's business.
      "const later = () => client.delete(id);",
    ],
    outOfScope: ["src/fixture-schema.test.ts"],
  },
  {
    rule: "kcvv/no-default-export-in-barrel",
    cwd,
    file: "src/index.ts",
    violations: [
      "const Foo = 1;\nexport default Foo;",
      "export default () => 1;",
      "const a = 1;\nexport { a as default };",
      'export { default } from "./a";',
      'export * as default from "./a";',
      'export * as "default" from "./a";',
      'export { x as "default" } from "./a";',
    ],
    allowed: [
      'export { a } from "./a";',
      'export * from "./a";',
      'export * as ns from "./a";',
      'export { default as Foo } from "./foo";',
      'export type { T } from "./t";',
    ],
    // A file that is not a barrel may have a default export; a sub-barrel is a barrel.
    outOfScope: ["src/not-a-barrel.ts"],
  },
  {
    rule: "kcvv/no-default-export-in-barrel",
    cwd,
    file: "src/preview/index.ts",
    violations: ["const Foo = 1;\nexport default Foo;"],
    allowed: ['export { a } from "./a";'],
  },
  {
    rule: "kcvv/no-guidance-abstraction",
    cwd,
    file: "src/article.ts",
    violations: [
      "const s = withPlaceholder(x);",
      "const sectionIntro = {};",
      "const o = { withPlaceholder: 1 };",
      'import { sectionIntro } from "./intro";',
      'import { g } from "./article-guidance";',
      'import { g } from "./article-guidance.ts";',
      'import { g } from "../article-guidance.js";',
      'export { g } from "./article-guidance";',
      'export * from "./article-guidance";',
    ],
    allowed: [
      'const description = "inline guidance";',
      'import { g } from "./guide-content";',
      'import { g } from "./guidance-helpers";',
      'import { g } from "./my-guidance-notes";',
      "const withPlaceholders = 1;",
      "const placeholder = 1;",
    ],
    outOfScope: ["src/article.test.ts"],
  },
  {
    rule: "kcvv/no-guidance-file",
    cwd,
    file: "src/article-guidance.ts",
    violations: ["export const a = 1;"],
    allowed: [],
    outOfScope: [
      "src/article.ts",
      "src/guidance.ts",
      "src/article-guidance-notes.ts",
    ],
  },
  {
    rule: "kcvv/no-guidance-file",
    cwd,
    file: "src/deep/section-guidance.tsx",
    violations: ["export const a = 1;"],
    allowed: [],
  },
];

// R32, R123 and R34 (#4000): the same three rules guard both Sanity packages (a twin config). A chain is read as one
// expression, so a field that has a message must not hide a sibling that has none.
const schemaRuleCases = (cwd: string): RuleCase[] => [
  {
    rule: "kcvv/required-needs-message",
    cwd,
    file: "src/fixture-schema.ts",
    violations: [
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required() });',
      'const f = defineField({ name: "a", type: "string", validation: (Rule) => Rule.required() });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().max(240) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().uri({ scheme: ["https"] }).custom(check) });',
      "const f = defineField({ name: 'a', type: 'string', validation: (r) =>\n  r\n    .required()\n    .min(1) });",
      // An `.error(...)` inside a callback is no message of the `required()` that holds the callback.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().custom(async (v) => { try { return await check(v) } catch (e) { console.error(e); return true } }) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().custom((v) => { log.warning("x"); return true }) });',
      // A message call with no text says nothing.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().warning("") });',
      "const f = defineField({ name: 'a', type: 'string', validation: (r) => r.required().error('') });",
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().error() });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().warning() });',
      "const f = defineField({ name: 'a', type: 'string', validation: (r) => r.required().error(``) });",
      // A message that comes before the `required()` is not its message.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.max(80).error("Maximaal 80").required() });',
      // A sibling rule in an array that has a message does not cover the bare one.
      'const f = defineField({ name: "a", type: "string", validation: (r) => [r.required(), r.max(80).error("Maximaal 80")] });',
      // The message of a sibling field does not cover the bare one.
      'const t = defineType({ name: "t", type: "object", fields: [defineField({ name: "a", type: "string", validation: (r) => r.required() }), defineField({ name: "b", type: "string", validation: (r) => r.required().error("Verplicht. Uitleg.") })] });',
      // An inline field of an object type, not wrapped in `defineField`.
      'const t = defineType({ name: "t", type: "object", fields: [{ name: "a", type: "string", validation: (r) => r.required() }] });',
    ],
    allowed: [
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().error("Verplicht. Uitleg.") });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().min(1).error("Verplicht. Uitleg.") });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().error("Verplicht. Uitleg.").custom(check) });',
      // The same rule that only warns carries its message too.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().warning("Geef een alt-tekst.") });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => [r.required().error("Verplicht. Uitleg."), r.max(80)] });',
      "const f = defineField({ name: 'a', type: 'string', validation: (r) =>\n  r\n    .required()\n    .min(1)\n    .error('Verplicht. Uitleg.') });",
      // A message held in a variable, or a template with a value in it, is a text.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().error(MESSAGE) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.required().warning(`${what}`) });',
      // No `required()`: not this rule's business.
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.max(80) });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.min(1).error("Minstens één.") });',
      'const f = defineField({ name: "a", type: "string", validation: (r) => r.custom(check) });',
      'const f = defineField({ name: "a", type: "string" });',
      "const required = () => 1; const a = required();",
    ],
    outOfScope: ["src/fixture-schema.test.ts"],
  },
  {
    rule: "kcvv/error-starts-with-verplicht",
    cwd,
    file: "src/fixture-schema.ts",
    violations: [
      'const v = (r) => r.required().error("Zonder naam staat de pagina leeg.");',
      'const v = (r) => r.required().error("Verplicht — kies een categorie.");',
      'const v = (r) => r.required().error("Verplicht: een geldig adres.");',
      'const v = (r) => r.required().error("Verplicht voor toegankelijkheid.");',
      'const v = (r) => r.required().error("verplicht. kleine letter");',
      'const v = (r) => r.required().error("Verplicht zonder punt");',
      'const v = (r) => r.required().min(1).error("Voeg minstens één foto toe.");',
      'const v = (r) => [r.required().min(1).error("Voeg een foto toe."), r.max(80).error("Maximaal 80.")];',
      "const v = (r) => r.required().error(`Zonder ${what} staat de pagina leeg.`);",
      'const v = (r) => r.required().error("").custom(check);',
      // A rule holds one message and the last `.error(...)` replaces the rest: an empty value shows "Maximaal 5".
      'const v = (r) => r.required().error("Verplicht. Uitleg.").max(5).error("Maximaal 5");',
      'const v = (r) => r.required().min(1).error("Verplicht. Uitleg.").max(5).error("Maximaal 5.");',
      // An `.error(...)` earlier in a chain that holds a `required()` is its message too.
      'const v = (r) => r.max(80).error("Maximaal 80").required();',
    ],
    allowed: [
      'const v = (r) => r.required().error("Verplicht. Zonder naam staat de pagina leeg.");',
      'const v = (r) => r.required().error("Verplicht.");',
      'const v = (r) => r.required().min(1).error("Verplicht. Voeg minstens één foto toe.");',
      "const v = (r) => r.required().error(`Verplicht. Zonder ${what} staat de pagina leeg.`);",
      // An `.error(...)` with no `required()` in its chain is no required rule.
      'const v = (r) => r.max(80).error("Maximaal 80 foto\'s.");',
      'const v = (r) => r.min(1).error("Minstens één Q&A-paar vereist.");',
      'const v = (r) => [r.required().error("Verplicht. Uitleg."), r.max(80).error("Maximaal 80.")];',
      // The last `.error(...)` of a chain holds the message: a message written before it is replaced.
      'const v = (r) => r.min(1).error("Minstens één.").required().error("Verplicht. Uitleg.");',
      // A `.warning(...)` is not an `.error(...)`.
      'const v = (r) => r.required().warning("Geef een alt-tekst.");',
      // Known limit: a message held in a variable is not read.
      "const v = (r) => r.required().error(MESSAGE);",
    ],
    outOfScope: ["src/fixture-schema.test.ts"],
  },
  {
    rule: "kcvv/prepare-at-most-three-statements",
    cwd,
    file: "src/fixture-schema.ts",
    violations: [
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare({ a }) { const x = a; const y = x; const z = y; return z } } });",
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare: ({ a }) => { const x = a; const y = x; const z = y; return z } } });",
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare: function (sel) { const x = sel; const y = x; const z = y; return z } } });",
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, 'prepare': ({ a }) => { const x = a; const y = x; const z = y; return z } } });",
      // Four statements, however short the lines: statements are counted.
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare({ k }) { if (!k) return {}; if (k === 1) return {}; if (k === 2) return {}; return {} } } });",
      // An inline preview of an array member is an inline `prepare` too.
      "const t = defineField({ name: 'cards', type: 'array', of: [{ type: 'object', fields: [], preview: { select: {}, prepare({ a }) { const x = a; const y = x; const z = y; return z } } }] });",
    ],
    allowed: [
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare({ a }) { const x = a; const y = x; return { title: y } } } });",
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare: ({ a }) => ({ title: a }) } });",
      // However tall the object, an arrow that returns it is one statement.
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare: ({ a, b }) => ({ title: a, subtitle: b, media: undefined, extra: [1, 2, 3, 4, 5], more: { a: 1, b: 2 } }) } });",
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: {}, prepare({ a }) { return { title: a, subtitle: a, media: a, other: a } } } });",
      // A named function from `src/preview/` is not inline.
      "const t = defineType({ name: 't', type: 'object', fields: [], preview: { select: previewSelect, prepare: preparePreview } });",
      // A long function that is not a `prepare` property is no preview.
      "const t = { transform({ a }) { const x = a; const y = x; const z = y; return z } };",
      "const t = { validation: (r) => { const x = 1; const y = 2; const z = 3; return r.custom(() => x + y + z) } };",
    ],
    outOfScope: ["src/fixture-schema.test.ts"],
  },
];

const REACT_VIOLATIONS = [
  'import { useState } from "react";',
  'import React from "react";',
  'import * as R from "react";',
  'import { createRoot } from "react-dom/client";',
  'import { jsx } from "react/jsx-runtime";',
  'import { Card } from "@sanity/ui";',
  'import { vars } from "@sanity/ui/theme";',
  'export { useState } from "react";',
  'import type { FC } from "react";',
];

const REACT_ALLOWED = [
  'import { LinkIcon } from "@sanity/icons/Link";',
  'import { defineField } from "sanity";',
  'import { x } from "./react-helpers";',
  'import x from "reactive-lib";',
  'import { y } from "react-is";',
];

const cases: RuleCase[] = [
  {
    rule: "kcvv/no-react-import",
    cwd: schemas,
    file: "src/article.ts",
    violations: REACT_VIOLATIONS,
    allowed: REACT_ALLOWED,
  },
  {
    rule: "kcvv/no-tsx-file",
    cwd: schemas,
    file: "src/fixture.tsx",
    violations: ["export const a = 1;", "export const A = () => <div />;"],
    allowed: [],
    outOfScope: ["src/article.ts"],
  },
  {
    rule: "kcvv/field-name-camel-case",
    cwd: schemas,
    file: "src/article.ts",
    violations: [
      "const f = defineField({ name: 'first_name', type: 'string' });",
      "const f = defineField({ name: 'first-name', type: 'string' });",
      "const f = defineField({ name: 'FirstName', type: 'string' });",
      "const f = defineField({ name: '_key', type: 'string' });",
      "const f = defineField({ name: '1st', type: 'string' });",
      "const f = defineField({ name: '', type: 'string' });",
      "const t = defineType({ name: 'x', type: 'object', fields: [{ name: 'my_field', type: 'string' }] });",
      "const t = defineField({ name: 'x', type: 'object', fields: [{ name: 'MyField', type: 'string' }] });",
      // A quoted key is the same key.
      'const f = defineField({ "name": "bad_name", type: "string" });',
      "const t = defineType({ name: 'x', type: 'object', \"fields\": [{ name: 'my_field', type: 'string' }] });",
      "const t = defineType({ name: 'x', type: 'object', fields: [{ \"name\": 'my_field', type: 'string' }] });",
    ],
    allowed: [
      "const f = defineField({ name: 'firstName', type: 'string' });",
      "const f = defineField({ name: 'psdId', type: 'string' });",
      'const f = defineField({ "name": "firstName", type: "string" });',
      "const f = defineField({ name: 'h2Title', type: 'string' });",
      "const f = defineField({ name: 'url', type: 'url' });",
      "const t = defineType({ name: 'Some_Type', type: 'object', fields: [] });",
      "const f = defineField({ title: 'First_Name', name: 'firstName', type: 'string' });",
      "const f = other({ name: 'a_b' });",
      "const t = defineType({ name: 'x', type: 'object', fields: [{ name: 'myField', type: 'string' }] });",
    ],
  },
  {
    // R33 (#4001): an image field name says what the picture is.
    rule: "kcvv/no-generic-image-field",
    cwd: schemas,
    file: "src/article.ts",
    violations: [
      "const f = defineField({ name: 'image', type: 'image' });",
      "const f = defineField({ name: 'mainImage', type: 'image' });",
      "const f = defineField({ name: 'picture', type: 'image' });",
      "const f = defineField({ type: 'image', name: 'img' });",
      'const f = defineField({ "name": "image", "type": "image" });',
      "const t = defineType({ name: 'x', type: 'object', fields: [{ name: 'image', type: 'image' }] });",
    ],
    allowed: [
      "const f = defineField({ name: 'coverImage', type: 'image' });",
      "const f = defineField({ name: 'bannerImage', type: 'image' });",
      // The name is free on a field that holds no picture.
      "const f = defineField({ name: 'image', type: 'string' });",
      "const t = defineType({ name: 'image', type: 'object', fields: [] });",
      // An image deeper inside does not make its parent an image field.
      "const f = defineField({ name: 'image', type: 'object', fields: [{ name: 'photo', type: 'image' }] });",
    ],
  },
  ...validatorCases(schemas),
  ...validatorCases(studio),
  ...schemaRuleCases(schemas),
  ...schemaRuleCases(studio),
  {
    rule: "kcvv/no-define-schema-outside-schemas",
    cwd: studio,
    file: "src/actions/fixture.ts",
    violations: [
      'import { defineType } from "sanity";',
      'import { defineField } from "sanity";',
      'import { defineType as dt } from "sanity";',
      'import * as s from "sanity";',
      'import { defineField } from "@sanity/types";',
      'export { defineType } from "sanity";',
    ],
    allowed: [
      'import { defineConfig, useClient } from "sanity";',
      'import type { SchemaTypeDefinition } from "sanity";',
      'import { defineType } from "./local";',
    ],
    // A test builds fixture types with them.
    outOfScope: ["src/actions/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-sanity-client-build",
    cwd: ops,
    file: "src/foo/run.ts",
    violations: [
      'import { createClient } from "@sanity/client";',
      'import { createClient as make } from "@sanity/client";',
      'import * as sc from "@sanity/client";',
      'import { getCliClient } from "sanity/cli";',
      'import { createClient } from "next-sanity";',
      'import { createClient } from "sanity";',
      'export { createClient } from "@sanity/client";',
    ],
    allowed: [
      'import type { SanityClient } from "@sanity/client";',
      'import { client } from "../shared/sanity-client";',
      'import { defineCliConfig } from "sanity/cli";',
      'import { x } from "@sanity/client-helpers";',
    ],
    exempt: ["src/shared/sanity-client.ts"],
  },
];

proveRuleCases(cases);
