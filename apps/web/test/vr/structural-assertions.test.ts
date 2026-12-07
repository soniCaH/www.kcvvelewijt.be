/**
 * The anti-no-op half of the structural-assertion mechanism (#2861,
 * `structural-assertions.ts` in this same directory). `postVisit` in
 * `.storybook/test-runner.ts` only runs an assertion when a story is tagged
 * for it — which means a renamed or deleted tag makes the assertion vanish
 * silently, exactly the failure mode this whole mechanism exists to close
 * (the guard it replaces, `apps/web/test/e2e/scroll-arrows.spec.ts`'s
 * StandingsTable case, `test.skip()`s itself whenever the live sitemap
 * doesn't happen to carry a numbered table).
 *
 * This file runs as plain Vitest — part of the web gate
 * (`turbo run … --filter=@kcvv/web`) — so a broken tag fails fast, long before (and far more often
 * than) a 25–60 minute VR pass would ever catch it. Three ways a tag can be
 * present in a file yet never actually run in `postVisit` (review #2861):
 *
 *   1. **In a comment, not a `tags:` array.** A raw substring search over
 *      the whole file text matches a JSDoc example, a "don't use this tag"
 *      note, or a commented-out story just as readily as a live
 *      declaration. Fixed by parsing actual `tags: [...]` array literals
 *      out of comment-stripped source, not grepping the raw file.
 *   2. **The tagged story is excluded from the VR run itself.** The run is
 *      `test-storybook --includeTags vr --excludeTags vr-skip`
 *      (`apps/web/package.json`) — a story only gets visited, and its
 *      `postVisit` only runs, when its COMBINED tags (`combineTags` unions
 *      meta-level `tags` with the story's own — confirmed against
 *      `prepareStory`) include `vr` and exclude `vr-skip`. A tag can be
 *      textually present on a story whose meta never opted into `vr`, or
 *      that also carries `vr-skip` (on the story itself, or on the file's
 *      meta — which disables every story in the file) — reactive additions
 *      after a CI OOM/crash flake, exactly the kind of edit nobody thinks
 *      to cross-check against this mechanism.
 *   3. **A file extension this scan didn't look at.** `.storybook/main.ts`
 *      registers `../src/**\/*.stories.@(js|jsx|mjs|ts|tsx)` — a tag on a
 *      plain-TS `.stories.ts` file (no JSX required) is real and running,
 *      but a `.tsx`-only glob here would call it "nowhere referenced".
 *
 * `it.each` over the registry itself, mirroring
 * `apps/web/src/app/__tests__/cross-page-consistency.test.ts`'s "an empty
 * case list fails the run on its own" shape — Vitest rejects an `it.each`
 * with zero cases, so `STRUCTURAL_ASSERTIONS` accidentally emptying out
 * can't silently pass this file either.
 */
import { describe, expect, it } from "vitest";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STRUCTURAL_ASSERTIONS } from "./structural-assertions";
import {
  effectiveTagsAt,
  findTagsArrays,
  metaTags,
  metaTitle,
  storyBlocks,
  storyTags,
  stripComments,
} from "./story-source";

const srcDir = resolve(__dirname, "../../src");
// Mirrors `.storybook/main.ts`'s own `stories` glob exactly — see class 3
// in the file doc above.
const storyFiles = globSync("**/*.stories.{js,jsx,mjs,ts,tsx}", {
  cwd: srcDir,
}).sort();

describe("structural VR assertion tags stay wired to a story the VR run actually visits", () => {
  it.each(STRUCTURAL_ASSERTIONS)(
    'tag "$tag" is applied, via a real `tags:` array, to a story whose combined tags include "vr" and exclude "vr-skip"',
    ({ tag, description }) => {
      const occurrences = storyFiles.flatMap((relPath) => {
        const code = stripComments(
          readFileSync(resolve(srcDir, relPath), "utf8"),
        );
        return findTagsArrays(code)
          .filter((a) => a.tags.includes(tag))
          .map(({ index }) => ({ relPath, code, index }));
      });

      for (const { relPath, code, index } of occurrences) {
        const effectiveTags = effectiveTagsAt(code, index);

        expect(
          effectiveTags.has("vr"),
          `${relPath} applies structural-assertion tag "${tag}" to a ` +
            `story whose combined tags (meta ∪ story) do not include ` +
            `"vr". The VR run is \`test-storybook --includeTags vr\` ` +
            `(apps/web/package.json) — it never visits this story, so ` +
            `the assertion never runs. (${description})`,
        ).toBe(true);
        expect(
          effectiveTags.has("vr-skip"),
          `${relPath} applies structural-assertion tag "${tag}" to a ` +
            `story whose combined tags (meta ∪ story) also include ` +
            `"vr-skip". The VR run excludes it ` +
            `(\`--excludeTags vr-skip\`), so the assertion never runs. ` +
            `(${description})`,
        ).toBe(false);
      }

      expect(
        occurrences.length,
        `No *.stories.{js,jsx,mjs,ts,tsx} file applies the structural-` +
          `assertion tag "${tag}" inside a real \`tags:\` array ` +
          `(${description}). If it was renamed, removed, or only survives ` +
          `in a comment, the postVisit check in .storybook/test-runner.ts ` +
          `silently stops running — restore the tag on a story, or delete ` +
          `this entry from STRUCTURAL_ASSERTIONS in structural-assertions.ts.`,
      ).toBeGreaterThan(0);
    },
  );
});

// ---------------------------------------------------------------------------
// R187 + R223 (#3959): every `UI/*`, `Foundation/*`, `Layout/*` and `Features/*` story file carries the
// `vr` tag, on its meta or on at least one story, unless it is on the exception list below with its
// reason. `Pages/*` is free (R188 keeps the tag off it). The list only shrinks: a file that gains
// the tag leaves it (the last test below fails on a stale entry).
// ---------------------------------------------------------------------------

/** Story files with no `vr` tag on purpose, by path under `src`, each with its written reason. */
const VR_TAG_EXCEPTIONS: Readonly<Record<string, string>> = {
  "components/design-system/Skeleton/SkeletonBars.stories.tsx":
    "A loading skeleton, introduced with no baseline of its own (#2642); every call site renders through the four loading.tsx files, which have their own tests.",
  "components/design-system/SectionNavChip/SectionNavChip.stories.tsx":
    "A chrome chip whose pixels the vr-tagged OrganigramSectionNav story already pins in context; its resting and active states are asserted in SectionNavChip.test.tsx.",
  "components/design-system/LoadingAnnouncement/LoadingAnnouncement.stories.tsx":
    "Renders sr-only: visually empty in every story, so a screenshot has nothing to compare.",
  "components/club/ContactPage/MapEmbed.stories.tsx":
    "Embeds a third-party OpenStreetMap tile whose pixels the club does not control: non-deterministic.",
};

/** The `vr` tag, on the meta or on at least one story, in comment-stripped source. */
const carriesVr = (clean: string): boolean =>
  metaTags(clean).includes("vr") ||
  storyBlocks(clean).some((block) => storyTags(block.code).includes("vr"));

const VR_GROUP = /^(?:UI|Foundation|Layout|Features)\//u;

/** One break per story file in a `vr` group that carries no `vr` tag and is not an exception. */
const missingVrTagBreaks = (
  path: string,
  code: string,
  exceptions: Readonly<Record<string, string>> = VR_TAG_EXCEPTIONS,
): string[] => {
  const clean = stripComments(code);
  if (!VR_GROUP.test(metaTitle(clean) ?? "") || path in exceptions) return [];
  return carriesVr(clean)
    ? []
    : [`${path}: a ${metaTitle(clean)} story file has no vr tag`];
};

const STORY_WITHOUT_VR = `const meta = { title: "UI/Thing", tags: ["autodocs"] };
export default meta;
export const Default = {};
`;

describe("every story file in a vr group carries the vr tag, or is an exception with a reason (R187)", () => {
  it("reports a UI/, Foundation/, Layout/ or Features/ file with no vr tag", () => {
    for (const group of [
      "UI/Thing",
      "Foundation/Thing",
      "Layout/Thing",
      "Features/Club/Thing",
    ]) {
      expect(
        missingVrTagBreaks(
          "a.stories.tsx",
          STORY_WITHOUT_VR.replace("UI/Thing", group),
          {},
        ),
      ).toHaveLength(1);
    }
  });

  it("accepts the tag on the meta, on one story, or a Pages/ file, and does not read a comment as the tag", () => {
    expect(
      missingVrTagBreaks(
        "a.stories.tsx",
        STORY_WITHOUT_VR.replace('"autodocs"', '"autodocs", "vr"'),
        {},
      ),
    ).toEqual([]);
    expect(
      missingVrTagBreaks(
        "a.stories.tsx",
        `${STORY_WITHOUT_VR}export const Tagged = { tags: ["vr"] };\n`,
        {},
      ),
    ).toEqual([]);
    expect(
      missingVrTagBreaks(
        "a.stories.tsx",
        STORY_WITHOUT_VR.replace("UI/Thing", "Pages/Thing"),
        {},
      ),
    ).toEqual([]);
    expect(
      missingVrTagBreaks(
        "a.stories.tsx",
        `// tags: ["vr"]\n${STORY_WITHOUT_VR}`,
        {},
      ),
    ).toHaveLength(1);
  });

  it("lets an exception file through, and only that file", () => {
    expect(
      missingVrTagBreaks("a.stories.tsx", STORY_WITHOUT_VR, {
        "a.stories.tsx": "why",
      }),
    ).toEqual([]);
    expect(
      missingVrTagBreaks("b.stories.tsx", STORY_WITHOUT_VR, {
        "a.stories.tsx": "why",
      }),
    ).toHaveLength(1);
  });

  it("holds on the real tree: every UI/, Foundation/, Layout/ and Features/ story file carries vr or is on the exception list", () => {
    expect(storyFiles.length).toBeGreaterThan(100);
    expect(
      storyFiles.flatMap((relPath) =>
        missingVrTagBreaks(
          relPath,
          readFileSync(resolve(srcDir, relPath), "utf8"),
        ),
      ),
    ).toEqual([]);
  });

  it("keeps the exception list honest: each entry is a story file with no vr tag and a written reason", () => {
    for (const [relPath, reason] of Object.entries(VR_TAG_EXCEPTIONS)) {
      expect(reason.length, `${relPath} has no reason`).toBeGreaterThan(20);
      expect(storyFiles, `${relPath} is not a story file`).toContain(relPath);
      const clean = stripComments(
        readFileSync(resolve(srcDir, relPath), "utf8"),
      );
      expect(
        carriesVr(clean),
        `${relPath} carries the vr tag now: remove it from the list`,
      ).toBe(false);
    }
  });
});
