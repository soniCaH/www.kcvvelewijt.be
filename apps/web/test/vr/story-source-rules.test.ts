/**
 * Prose rules about Storybook and the VR baselines that a script can hold
 * (#3972: R38, R39, R44, R45, R148, R150, R188, R189, R202; #4009: R64; #4007: R42, R43, R183). Each rule is a pure
 * check over file names and text, tested twice: on an inline bad and good
 * sample (the bad one is reported, by rule), and on the real tree (zero
 * breaks, and the scan read at least one file). Stories are read as text by
 * `story-source.ts`, like `structural-assertions.test.ts` beside it. Gaps, one
 * line each: R189 and R202 do not follow a value a helper above the meta hands
 * to the meta or a story (`loaders: [coldLoader]`, `parameters: debugParameters`).
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { globSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storyNameFromExport, toId } from "storybook/internal/csf";
import {
  blankComments,
  effectiveTagsAt,
  findTagsArrays,
  metaObject,
  metaTags,
  metaTitle,
  storyTags,
  storyBlocks,
  stripComments,
} from "./story-source";
import { VR_VIEWPORT_NAMES } from "./viewport-scoping";

const webDir = resolve(__dirname, "../..");
const srcDir = resolve(webDir, "src");
const designSystemDir = resolve(srcDir, "components/design-system");

/** Git-tracked files under `dir` (relative to apps/web): a Finder `.DS_Store` on disk is not the tree. */
const trackedIn = (dir: string): string[] =>
  execFileSync("git", ["ls-files", "-z", "--", dir], {
    cwd: webDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter(Boolean)
    .map((path) => path.slice(dir.length + 1));

/** The groups of the Storybook navigation (apps/web/CLAUDE.md, R08). */
const STORY_GROUP = /^(?:Foundation|UI|Features|Layout|Pages)\//u;

// ---------------------------------------------------------------------------
// R38: every `UI/` and `Features/` story file sets `tags: ["autodocs"]` on meta.
// ---------------------------------------------------------------------------

const autodocsBreak = (path: string, code: string): string | null => {
  const clean = stripComments(code);
  const title = metaTitle(clean);
  if (!title || !/^(?:UI|Features)\//.test(title)) return null;
  return metaTags(clean).includes("autodocs")
    ? null
    : `${path}: "${title}" has no tags: ["autodocs"] on its meta`;
};

// ---------------------------------------------------------------------------
// R39: a design-system component folder has a story titled `UI/<Name>` and a
// line in the barrel.
// ---------------------------------------------------------------------------

interface DesignSystemFolder {
  name: string;
  /** Story file name (`Alert.stories.tsx`) and its meta title. */
  stories: { file: string; title: string | undefined }[];
  barrel: string;
}

/** The component folders among the entries of the design-system folder: not `_internal`, not the module's `tests/`. */
const componentFolders = (
  entries: { name: string; isDirectory: () => boolean }[],
): string[] =>
  entries
    .filter(
      (e) => e.isDirectory() && !e.name.startsWith("_") && e.name !== "tests",
    )
    .map((e) => e.name);

const designSystemFolderBreaks = ({
  name,
  stories,
  barrel,
}: DesignSystemFolder): string[] => {
  const breaks: string[] = [];
  if (stories.length === 0) breaks.push(`${name}: no story file`);
  for (const { file, title } of stories) {
    // `Alert.stories.tsx` -> `Alert`; `JerseyIllustration.vocabulary.stories.tsx`
    // -> `JerseyIllustration`, whose title may nest (`UI/JerseyIllustration/Vocabulary`).
    const stem = file.split(".")[0]!;
    if (title !== `UI/${stem}` && !title?.startsWith(`UI/${stem}/`)) {
      breaks.push(`${name}/${file}: title ${title} is not UI/${stem}`);
    }
  }
  // A commented-out export is not an export.
  const imported = new RegExp(
    `from\\s*["']\\./${name}(?:/[^"']*)?["']`,
    "u",
  ).test(stripComments(barrel));
  if (!imported) breaks.push(`${name}: not in the design-system barrel`);
  return breaks;
};

// ---------------------------------------------------------------------------
// R44: no pipe table in an `.mdx` file (Storybook 11 has no remark-gfm, so it
// compiles to a literal paragraph).
// ---------------------------------------------------------------------------

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/u;

/** 1-based line numbers of a pipe table's separator row, outside code fences. */
const pipeTableLines = (mdx: string): number[] => {
  const lines = mdx.split("\n");
  // A line is inside a fence when an odd number of fence lines precede it (a fence line itself is not).
  const isFence = (line: string) => /^\s*(?:```|~~~)/u.test(line);
  return lines.flatMap((line, i) => {
    const fencesBefore = lines.slice(0, i + 1).filter(isFence).length;
    if (fencesBefore % 2 === 1 || isFence(line)) return [];
    const header = lines[i - 1] ?? "";
    return header.includes("|") &&
      line.includes("|") &&
      TABLE_SEPARATOR.test(line)
      ? [i + 1]
      : [];
  });
};

// ---------------------------------------------------------------------------
// R45: a Foundation page is one `.mdx` with a `<Meta title>`, no story wrapper.
// ---------------------------------------------------------------------------

const foundationPageBreaks = (path: string, mdx: string): string[] => {
  return /<Meta\s+title=["']Foundation\/[^"']+["']\s*\/>/u.test(mdx)
    ? []
    : [`${path}: no <Meta title="Foundation/..." />`];
};

const foundationWrapperBreaks = (
  storyFiles: { path: string; title: string | undefined }[],
): string[] => {
  return storyFiles
    .filter(
      ({ path, title }) =>
        title?.startsWith("Foundation/") ||
        path.includes("stories/foundation/"),
    )
    .map(
      ({ path }) => `${path}: a Foundation page is a .mdx, not a story file`,
    );
};

// ---------------------------------------------------------------------------
// R148: the fixture pool equals its manifest.
// ---------------------------------------------------------------------------

/** Files of the pool folder that are not pool images. */
const POOL_NON_IMAGES = ["README.md", "index.ts", "manifest.json"];
/** The one image the sync does not manage (see the folder's README). */
const POOL_HAND_PLACED = "jeugdbestuur-group.jpg";

/** The `filename` of every entry of the manifest's `fixtures` list. */
const manifestFilenames = (manifest: unknown): string[] => {
  const fixtures =
    typeof manifest === "object" && manifest !== null && "fixtures" in manifest
      ? manifest.fixtures
      : [];
  return Array.isArray(fixtures)
    ? fixtures.flatMap((f: unknown) =>
        typeof f === "object" &&
        f !== null &&
        "filename" in f &&
        typeof f.filename === "string"
          ? [f.filename]
          : [],
      )
    : [];
};

const fixturePoolBreaks = (
  onDisk: string[],
  manifestFiles: string[],
): string[] => {
  const images = onDisk.filter((f) => !POOL_NON_IMAGES.includes(f));
  const stray = images.filter(
    (f) => !f.endsWith(".webp") && f !== POOL_HAND_PLACED,
  );
  const webp = images.filter((f) => f.endsWith(".webp"));
  return [
    ...stray.map((f) => `${f}: not a .webp pool image`),
    ...webp
      .filter((f) => !manifestFiles.includes(f))
      .map((f) => `${f}: on disk, not in the manifest`),
    ...manifestFiles
      .filter((f) => !webp.includes(f))
      .map((f) => `${f}: in the manifest, not on disk`),
  ];
};

// ---------------------------------------------------------------------------
// R150: a committed baseline is `<story-id>--<viewport>.png`, nothing else.
// ---------------------------------------------------------------------------

const BASELINE_NAME = new RegExp(
  `^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*--(?:${VR_VIEWPORT_NAMES.join("|")})\\.png$`,
  "u",
);

// ---------------------------------------------------------------------------
// R188: no `Pages/*` story carries the `vr` tag.
// ---------------------------------------------------------------------------

const pagesVrBreaks = (path: string, code: string): string[] => {
  const clean = stripComments(code);
  if (!metaTitle(clean)?.startsWith("Pages/")) return [];
  return [metaTags(clean), ...storyBlocks(clean).map((b) => storyTags(b.code))]
    .filter((tags) => tags.includes("vr"))
    .map(() => `${path}: a Pages/ story carries the vr tag`);
};

// ---------------------------------------------------------------------------
// R189: a story that uses `armColdLoadHash` carries `tags: ["!autodocs"]`.
// ---------------------------------------------------------------------------

const coldLoadBreaks = (path: string, code: string): string[] => {
  const clean = stripComments(code);
  const breaks: string[] = [];
  const check = (where: string, region: string, tagIndex: number) => {
    if (!/\barmColdLoadHash\s*\(/u.test(region)) return;
    if (!effectiveTagsAt(clean, tagIndex).has("!autodocs")) {
      breaks.push(`${path}: ${where} uses armColdLoadHash without "!autodocs"`);
    }
  };
  // Meta region: a use there reaches every story, so the meta must carry it.
  // A loader that a helper above the meta builds is not a use until the meta or a story takes it.
  check("the meta", metaObject(clean), 0);
  for (const block of storyBlocks(clean)) {
    check(block.name, block.code, block.index);
  }
  return breaks;
};

// ---------------------------------------------------------------------------
// R202: `vr: { disable: true }` goes on one story export, never on the meta.
// ---------------------------------------------------------------------------

const VR_DISABLE = /\bvr\s*:\s*\{[^}]*\bdisable\s*:\s*true\b/u;

const vrDisableOnMetaBreaks = (path: string, code: string): string[] => {
  const clean = stripComments(code);
  // The meta object itself: a helper above it that only a story uses is a per-story opt-out.
  return VR_DISABLE.test(metaObject(clean))
    ? [`${path}: vr: { disable: true } on the meta disables every story`]
    : [];
};

// ---------------------------------------------------------------------------
// R42: `vr: { disable: true }` carries a comment block of four parts right above it: the reason
// (`vr.disable:`), the steps to reproduce (`Repro:`), who approved it (`Approved by:`) and the date to
// look again (`Re-evaluate:`). The template is in docs/agents/testing-ops.md. A part may run over
// several `//` lines. Gap: the text of each part is not judged, only that it is there.
// ---------------------------------------------------------------------------

const lineOf = (code: string, index: number): number =>
  code.slice(0, index).split("\n").length - 1;

const COMMENT_LINE = /^\s*(?:\/\/|\/?\*)/u;

/** The comment lines that run unbroken right above line `index` (0-based). */
const commentBlockAbove = (lines: string[], index: number): string[] => {
  const before = lines.slice(0, index);
  return before.slice(before.findLastIndex((l) => !COMMENT_LINE.test(l)) + 1);
};

const VR_DISABLE_PARTS = [
  ["a reason (vr.disable:)", /\bvr\.disable:\s*\S/u],
  ["the steps (Repro:)", /\bRepro:\s*\S/u],
  ["the approver (Approved by:)", /\bApproved by:\s*\S/u],
  ["the date (Re-evaluate:)", /\bRe-evaluate:\s*\S/u],
] as const;

const vrDisableCommentBreaks = (path: string, code: string): string[] => {
  const lines = code.split("\n");
  const blanked = blankComments(code);
  return Array.from(
    blanked.matchAll(new RegExp(VR_DISABLE.source, "gu")),
    ({ index }) => {
      const line = lineOf(blanked, index);
      const block = commentBlockAbove(lines, line).join("\n");
      const missing = VR_DISABLE_PARTS.filter(([, part]) => !part.test(block));
      return missing.length === 0
        ? null
        : `${path}:${line + 1}: vr: { disable: true } has no ${missing.map(([name]) => name).join(", ")} in the comment above it`;
    },
  ).filter((found) => found !== null);
};

// ---------------------------------------------------------------------------
// R43: a `vr-skip` tag has its reason on a comment line: a comment right above the tag, or right above the
// story export (or meta) that holds it. Gap: the text of the comment is not judged.
// ---------------------------------------------------------------------------

const vrSkipReasonBreaks = (path: string, code: string): string[] => {
  const lines = code.split("\n");
  const blanked = blankComments(code);
  return findTagsArrays(blanked)
    .filter(({ tags }) => tags.includes("vr-skip"))
    .flatMap(({ index }) => {
      const line = lineOf(blanked, index);
      const declaration = lines
        .slice(0, line + 1)
        .findLastIndex((l) =>
          /^(?:export\s+)?const\s|^export\s+default\s/u.test(l),
        );
      const reasoned =
        commentBlockAbove(lines, line).length > 0 ||
        (declaration >= 0 && commentBlockAbove(lines, declaration).length > 0);
      return reasoned
        ? []
        : [
            `${path}:${line + 1}: a vr-skip tag has no reason on a comment line`,
          ];
    });
};

// ---------------------------------------------------------------------------
// R183: a design-system component has a `<Name>.test.ts(x)`, in its folder or in `tests/` (the module's
// `tests/` folder is where a new test goes, docs/agents/module-borders.md). A test of a part of the
// folder (`useStar.test.ts`) is not the component's.
// ---------------------------------------------------------------------------

const designSystemTestBreaks = ({
  name,
  folderFiles,
  testsFiles,
}: {
  name: string;
  folderFiles: string[];
  testsFiles: string[];
}): string[] => {
  const own = [`${name}.test.ts`, `${name}.test.tsx`];
  return [...folderFiles, ...testsFiles].some((f) => own.includes(f))
    ? []
    : [`${name}: no ${name}.test.ts(x) in its folder or in tests/`];
};

// ---------------------------------------------------------------------------
// R64: a narrowed story leaves no baseline PNG behind. Narrowing `vr.viewports` from three to one does
// not delete the other two PNGs (a scoped capture only writes what it requests), so they stay on disk,
// uncompared. The same holds for a story that is disabled, tagged `vr-skip` or deleted. Gap: a story id
// is read from the meta title and the export name, as Storybook does, and a story that gets its viewports
// or its `vr` tag from outside its own file (a helper, the preview) reads as unscoped, so it can hide one.
// ---------------------------------------------------------------------------

interface StoryCapture {
  /** `null`: no `viewports` list in the file, so every viewport is captured. */
  viewports: readonly string[] | null;
  /** No `vr` tag once Storybook has merged them, a `vr-skip` tag or a `vr: { disable: true }`: never compared. */
  skipped: boolean;
}

/** `region` with the contents of every string blanked, so a sentence in a `description` holds no key. */
const withoutStringContents = (region: string): string =>
  region.replace(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/gu,
    (token) => token[0]! + " ".repeat(token.length - 2) + token.at(-1)!,
  );

/**
 * The viewports of `parameters.vr.viewports` in `region`; `null` for a spread of the full set, `undefined` for
 * none. Only a `viewports` key inside a `vr: { ... }` object is read, and never one in a string.
 */
const viewportsIn = (region: string): readonly string[] | null | undefined => {
  const masked = withoutStringContents(region);
  const key = /\bvr\s*:\s*\{[^{}]*?\bviewports\s*:\s*\[/u.exec(masked);
  if (!key) return undefined;
  const open = key.index + key[0].length;
  const list = region.slice(open, masked.indexOf("]", open));
  return list.includes("...")
    ? null
    : Array.from(list.matchAll(/["'](\w+)["']/gu), (m) => m[1]!);
};

/** Storybook's `combineTags`: the meta's tags, then the story's; a later `!x` removes `x`. */
const combineTags = (...lists: readonly (readonly string[])[]): Set<string> =>
  lists.flat().reduce((tags, tag) => {
    if (tag.startsWith("!")) tags.delete(tag.slice(1));
    else tags.add(tag);
    return tags;
  }, new Set<string>());

const storyCaptures = (code: string): Map<string, StoryCapture> => {
  const clean = stripComments(code);
  const title = metaTitle(clean);
  if (!title) return new Map();
  const meta = metaObject(clean);
  return new Map(
    storyBlocks(clean).map((block) => {
      const tags = combineTags(metaTags(clean), storyTags(block.code));
      // A story's own list, a spread of the full set included, overrides the meta's.
      const own = viewportsIn(block.code);
      return [
        toId(title, storyNameFromExport(block.name)),
        {
          viewports: own === undefined ? (viewportsIn(meta) ?? null) : own,
          skipped:
            VR_DISABLE.test(withoutStringContents(block.code)) ||
            VR_DISABLE.test(withoutStringContents(meta)) ||
            !tags.has("vr") ||
            tags.has("vr-skip"),
        },
      ] as const;
    }),
  );
};

const staleBaselineBreaks = (
  stories: ReadonlyMap<string, StoryCapture>,
  baselines: readonly string[],
): string[] =>
  baselines.flatMap((name) => {
    const match = /^(.+)--(mobile|tablet|desktop)\.png$/u.exec(name);
    if (!match) return [];
    const story = stories.get(match[1]!);
    if (!story) return [`${name}: no story has this id`];
    if (story.skipped) return [`${name}: the story is not compared`];
    return story.viewports && !story.viewports.includes(match[2]!)
      ? [`${name}: the story captures ${story.viewports.join(", ")} only`]
      : [];
  });

// ===========================================================================

const BAD_STORY = `
import type { Meta } from "@storybook/nextjs-vite";
const meta = { title: "UI/Thing", component: Thing } satisfies Meta<typeof Thing>;
export default meta;
export const Default = {};
`;

describe("Storybook and VR source rules, on known samples", () => {
  it("R38 reports a UI/ or Features/ story file with no autodocs tag on its meta", () => {
    expect(autodocsBreak("a.stories.tsx", BAD_STORY)).toContain("autodocs");
    expect(
      autodocsBreak(
        "a.stories.tsx",
        BAD_STORY.replace("component:", 'tags: ["vr"], component:'),
      ),
    ).toContain("autodocs");
    // A comment that names the tag is not the tag.
    expect(
      autodocsBreak(
        "a.stories.tsx",
        `// tags: ["autodocs"]\n${BAD_STORY.replace("UI/Thing", "Features/Club/Thing")}`,
      ),
    ).toContain("autodocs");
    // Only on a story, not the meta, is still a break.
    expect(
      autodocsBreak(
        "a.stories.tsx",
        `${BAD_STORY}export const Other = { tags: ["autodocs"] };`,
      ),
    ).toContain("autodocs");
  });

  it("R38 accepts autodocs on the meta and leaves Layout/ and Pages/ alone", () => {
    expect(
      autodocsBreak(
        "a.stories.tsx",
        BAD_STORY.replace("component:", 'tags: ["autodocs", "vr"], component:'),
      ),
    ).toBeNull();
    expect(
      autodocsBreak(
        "a.stories.tsx",
        BAD_STORY.replace("UI/Thing", "Layout/Thing"),
      ),
    ).toBeNull();
  });

  it("R38 and R188 read the meta object, not a fixture above or inside it", () => {
    const fixture = `const items = [{ title: "Ploegen", tags: ["vr", "autodocs"] }];
const meta = { title: "Features/Club/Thing", component: Thing, args: { tags: ["autodocs"] } };
export default meta;
export const Default = {};
`;
    // The title is the meta's, so the autodocs rule applies; fixture tags are not the meta's.
    expect(metaTitle(stripComments(fixture))).toBe("Features/Club/Thing");
    expect(autodocsBreak("a.stories.tsx", fixture)).toContain("autodocs");
    const page = fixture
      .replace("Features/Club/Thing", "Pages/Home")
      .replace('args: { tags: ["autodocs"] }', 'args: { tags: ["vr"] }');
    expect(pagesVrBreaks("a.stories.tsx", page)).toEqual([]);
    expect(
      pagesVrBreaks(
        "a.stories.tsx",
        `${page}export const S = { args: { tags: ["vr"] }, tags: ["vr"] };\n`,
      ),
    ).toHaveLength(1);
    // Braces in a string do not end the object early.
    expect(
      metaTitle(
        'const meta = { description: "a } b", title: "UI/X" };\nexport default meta;',
      ),
    ).toBe("UI/X");
  });

  it("the scanner reads on past a Dutch apostrophe in JSX text", () => {
    const code = `export const Cold = { render: () => <p>foto's van de club</p> };
// a comment with tags: ["vr"]
export const Other = { tags: ["!autodocs"] };
`;
    expect(stripComments(code)).not.toContain("a comment");
    expect(
      storyBlocks(stripComments(code)).map((b) => storyTags(b.code)),
    ).toEqual([[], ["!autodocs"]]);
  });

  it("R39 reports a design-system folder with no story, a wrong title or no barrel line", () => {
    const barrel = 'export { Thing } from "./Thing";';
    const ok = {
      name: "Thing",
      stories: [{ file: "Thing.stories.tsx", title: "UI/Thing" }],
      barrel,
    };
    expect(designSystemFolderBreaks(ok)).toEqual([]);
    expect(designSystemFolderBreaks({ ...ok, stories: [] })[0]).toContain(
      "no story file",
    );
    expect(
      designSystemFolderBreaks({
        ...ok,
        stories: [{ file: "Thing.stories.tsx", title: "Features/Thing" }],
      })[0],
    ).toContain("is not UI/Thing");
    expect(designSystemFolderBreaks({ ...ok, barrel: "" })[0]).toContain(
      "not in the design-system barrel",
    );
    // `./ThingElse` is not `./Thing`.
    expect(
      designSystemFolderBreaks({
        ...ok,
        barrel: 'export * from "./ThingElse";',
      })[0],
    ).toContain("not in the design-system barrel");
    // A nested title and a second story file of the folder are fine.
    expect(
      designSystemFolderBreaks({
        ...ok,
        stories: [
          ...ok.stories,
          {
            file: "Thing.vocabulary.stories.tsx",
            title: "UI/Thing/Vocabulary",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("R39 reads a commented-out barrel export as none and skips the tests folder", () => {
    const ok = {
      name: "Thing",
      stories: [{ file: "Thing.stories.tsx", title: "UI/Thing" }],
    };
    expect(
      designSystemFolderBreaks({
        ...ok,
        barrel: '// export { Thing } from "./Thing";',
      }),
    ).toEqual(["Thing: not in the design-system barrel"]);
    expect(
      designSystemFolderBreaks({
        ...ok,
        barrel: '/* export { Thing } from "./Thing"; */',
      }),
    ).toHaveLength(1);
    const dir = (name: string) => ({ name, isDirectory: () => true });
    expect(
      componentFolders([
        dir("Button"),
        dir("_internal"),
        dir("tests"),
        { name: "index.ts", isDirectory: () => false },
      ]),
    ).toEqual(["Button"]);
  });

  it("R38 and R189 do not read a tags array in a string, or a loader helper above the meta", () => {
    const described = `const meta = { title: "Features/X/Y", description: 'Example tags: ["autodocs"]' };
export default meta;
export const Default = {};
`;
    expect(autodocsBreak("a.stories.tsx", described)).toContain("autodocs");
    const helper = `const coldLoader = armColdLoadHash("#x");
const meta = { title: "UI/Thing", tags: ["autodocs"] };
export default meta;
export const Cold = { tags: ["!autodocs"], loaders: [coldLoader] };
export const Plain = {};
`;
    expect(coldLoadBreaks("a.stories.tsx", helper)).toEqual([]);
    // A loader called inside the meta still has to carry the tag.
    expect(
      coldLoadBreaks(
        "a.stories.tsx",
        helper.replace(
          '{ title: "UI/Thing", tags: ["autodocs"] }',
          '{ title: "UI/Thing", loaders: [armColdLoadHash("#y")] }',
        ),
      ),
    ).toHaveLength(1);
  });

  it("R202 does not read a helper above the meta that only a story uses", () => {
    const helper = `const debugParameters = { vr: { disable: true } };
const meta = { title: "UI/Thing" };
export default meta;
export const Debug = { parameters: debugParameters };
`;
    expect(vrDisableOnMetaBreaks("a.stories.tsx", helper)).toEqual([]);
    expect(
      vrDisableOnMetaBreaks(
        "a.stories.tsx",
        helper.replace(
          '{ title: "UI/Thing" }',
          '{ title: "UI/Thing", parameters: { vr: { disable: true } } }',
        ),
      ),
    ).toHaveLength(1);
  });

  it("R44 reports a pipe table in MDX, in every shape, and not one inside a code fence", () => {
    const table = "| a | b |\n| --- | --- |\n| 1 | 2 |";
    expect(pipeTableLines(`# T\n\n${table}\n`)).toEqual([4]);
    expect(pipeTableLines("a | b\n--- | ---\n1 | 2")).toEqual([2]);
    expect(pipeTableLines("| a | b |\n|:---|---:|\n")).toEqual([2]);
    expect(pipeTableLines(`\`\`\`\n${table}\n\`\`\`\n`)).toEqual([]);
    expect(
      pipeTableLines("<table><tr><td>a | b</td></tr></table>\n---\n"),
    ).toEqual([]);
    expect(pipeTableLines("Use `a | b` here.\n\n---\n")).toEqual([]);
  });

  it("R45 reports a Foundation page with no Meta title and a story wrapper on one", () => {
    expect(
      foundationPageBreaks("A.mdx", 'import { Meta } from "x";\n\n# A\n')[0],
    ).toContain("no <Meta");
    expect(
      foundationPageBreaks("A.mdx", '<Meta title="Colors" />')[0],
    ).toContain("no <Meta");
    expect(
      foundationPageBreaks("A.mdx", '<Meta title="Foundation/Colors" />'),
    ).toEqual([]);
    expect(
      foundationWrapperBreaks([
        { path: "src/stories/foundation/Colors.stories.tsx", title: undefined },
        { path: "src/components/X/X.stories.tsx", title: "Foundation/X" },
        { path: "src/components/Y/Y.stories.tsx", title: "UI/Y" },
      ]),
    ).toHaveLength(2);
  });

  it("R148 reports a pool image missing from the manifest, a manifest entry with no image and a stray image", () => {
    const ok = [
      "README.md",
      "index.ts",
      "manifest.json",
      "a.webp",
      POOL_HAND_PLACED,
    ];
    expect(fixturePoolBreaks(ok, ["a.webp"])).toEqual([]);
    expect(fixturePoolBreaks([...ok, "b.webp"], ["a.webp"])).toEqual([
      "b.webp: on disk, not in the manifest",
    ]);
    expect(fixturePoolBreaks(ok, ["a.webp", "c.webp"])).toEqual([
      "c.webp: in the manifest, not on disk",
    ]);
    expect(fixturePoolBreaks([...ok, "extra.png"], ["a.webp"])).toEqual([
      "extra.png: not a .webp pool image",
    ]);
    expect(fixturePoolBreaks([...ok, "other.jpg"], ["a.webp"])).toEqual([
      "other.jpg: not a .webp pool image",
    ]);
  });

  it("R150 reports a baseline name that is not story-id--viewport.png", () => {
    for (const good of [
      "ui-button--default--mobile.png",
      "features-home-newsgrid--balanced--desktop.png",
      "ui-x--all-sizes--tablet.png",
    ]) {
      expect(BASELINE_NAME.test(good), good).toBe(true);
    }
    for (const bad of [
      "ui-button--default.png",
      "ui-button--default--phone.png",
      "ui-button--default--mobile.PNG",
      "ui-button--default--mobile.png.bak",
      "UI-button--default--mobile.png",
      "ui-button-default--mobile.png",
      ".DS_Store",
      "notes.md",
    ]) {
      expect(BASELINE_NAME.test(bad), bad).toBe(false);
    }
  });

  it("R64 reports a baseline of a narrowed, skipped or deleted story, and not one a story still captures", () => {
    const stories = storyCaptures(`
const meta = { title: "UI/Thing", component: Thing, tags: ["vr"], parameters: { vr: { viewports: ["mobile"] } } };
export default meta;
export const Default = {};
export const Wide = { parameters: { vr: { viewports: ["tablet", "desktop"] } } };
export const Off = { parameters: { vr: { disable: true } } };
export const Skipped = { tags: ["vr-skip"] };
export const Full = { parameters: { vr: { viewports: [...VR_VIEWPORT_NAMES] } } };
export const NotThis = { tags: ["!vr"] };
`);
    // A sentence in a description is not a setting, nor is a `viewports` key outside `vr`.
    const prose = storyCaptures(`
const meta = { title: "UI/Prose", component: Thing, tags: ["vr"] };
export default meta;
export const Default = { parameters: { docs: { description: { story: 'Use viewports: ["mobile"] for the phone case' } } } };
export const Odd = { args: { viewports: ["tablet"] } };
export const Doc = { parameters: { docs: { description: { story: 'Set vr: { disable: true } to opt out' } } } };
`);
    // A real `vr: { disable: true }` is still read, on the story and on the meta.
    const disabled = storyCaptures(`
const meta = { title: "UI/Disabled", component: Thing, tags: ["vr"] };
export default meta;
export const Off = { parameters: { vr: { disable: true } } };
`);
    expect(
      staleBaselineBreaks(disabled, ["ui-disabled--off--mobile.png"]),
    ).toEqual(["ui-disabled--off--mobile.png: the story is not compared"]);
    expect(
      staleBaselineBreaks(prose, [
        "ui-prose--default--desktop.png",
        "ui-prose--odd--desktop.png",
        "ui-prose--doc--desktop.png",
      ]),
    ).toEqual([]);
    const noVr = storyCaptures(`
const meta = { title: "UI/Plain", component: Thing };
export default meta;
export const Default = {};
export const Opted = { tags: ["vr"] };
`);
    const negated = storyCaptures(`
const meta = { title: "UI/Negated", component: Thing, tags: ["!vr"] };
export default meta;
export const Default = { tags: ["vr"] };
export const Plain = {};
`);
    expect([...stories.keys()]).toEqual([
      "ui-thing--default",
      "ui-thing--wide",
      "ui-thing--off",
      "ui-thing--skipped",
      "ui-thing--full",
      "ui-thing--not-this",
    ]);
    expect(
      staleBaselineBreaks(stories, [
        "ui-thing--default--mobile.png",
        "ui-thing--default--tablet.png",
        "ui-thing--default--desktop.png",
        "ui-thing--wide--tablet.png",
        "ui-thing--wide--mobile.png",
        "ui-thing--off--mobile.png",
        "ui-thing--skipped--mobile.png",
        "ui-thing--full--desktop.png",
        "ui-thing--not-this--mobile.png",
        "ui-gone--default--mobile.png",
        "README.md",
      ]),
    ).toEqual([
      "ui-thing--default--tablet.png: the story captures mobile only",
      "ui-thing--default--desktop.png: the story captures mobile only",
      "ui-thing--wide--mobile.png: the story captures tablet, desktop only",
      "ui-thing--off--mobile.png: the story is not compared",
      "ui-thing--skipped--mobile.png: the story is not compared",
      "ui-thing--not-this--mobile.png: the story is not compared",
      "ui-gone--default--mobile.png: no story has this id",
    ]);
    // A meta with no `vr` tag leaves a story uncaptured unless the story sets it; a story that sets
    // `vr` under a meta that removed it is captured, a sibling is not.
    expect(
      staleBaselineBreaks(noVr, [
        "ui-plain--default--mobile.png",
        "ui-plain--opted--mobile.png",
      ]),
    ).toEqual(["ui-plain--default--mobile.png: the story is not compared"]);
    expect(
      staleBaselineBreaks(negated, [
        "ui-negated--default--mobile.png",
        "ui-negated--plain--mobile.png",
      ]),
    ).toEqual(["ui-negated--plain--mobile.png: the story is not compared"]);
  });

  it("R188 reports a vr tag on a Pages/ story and not a !vr tag or another group", () => {
    const pages = BAD_STORY.replace("UI/Thing", "Pages/Home");
    expect(
      pagesVrBreaks(
        "a.stories.tsx",
        pages.replace("component:", 'tags: ["vr"], component:'),
      ),
    ).toHaveLength(1);
    expect(
      pagesVrBreaks(
        "a.stories.tsx",
        `${pages}export const S = { tags: ["vr"] };`,
      ),
    ).toHaveLength(1);
    expect(
      pagesVrBreaks(
        "a.stories.tsx",
        `${pages}export const S = { tags: ["!vr"] };`,
      ),
    ).toEqual([]);
    expect(
      pagesVrBreaks(
        "a.stories.tsx",
        BAD_STORY.replace("component:", 'tags: ["vr"], component:'),
      ),
    ).toEqual([]);
  });

  it('R189 reports a story that uses armColdLoadHash without "!autodocs"', () => {
    const use = `loaders: [armColdLoadHash("#x")],`;
    const bad = `${BAD_STORY}export const Cold = { tags: ["!vr"], ${use} };\n`;
    expect(coldLoadBreaks("a.stories.tsx", bad)).toEqual([
      'a.stories.tsx: Cold uses armColdLoadHash without "!autodocs"',
    ]);
    // "!autodocs" on another story does not cover this one.
    expect(
      coldLoadBreaks(
        "a.stories.tsx",
        `${bad}export const Other = { tags: ["!autodocs"] };`,
      ),
    ).toHaveLength(1);
    expect(
      coldLoadBreaks(
        "a.stories.tsx",
        `${BAD_STORY}export const Cold = { tags: ["!vr", "!autodocs"], ${use} };`,
      ),
    ).toEqual([]);
    // Used on the meta: the meta carries it.
    expect(
      coldLoadBreaks(
        "a.stories.tsx",
        BAD_STORY.replace("component:", `${use} component:`),
      ),
    ).toHaveLength(1);
    // The import line and a comment are not a use.
    expect(
      coldLoadBreaks(
        "a.stories.tsx",
        `import { armColdLoadHash } from "x";\n// armColdLoadHash(\n${BAD_STORY}`,
      ),
    ).toEqual([]);
  });

  it("R202 reports vr disable on the meta and not on a story export", () => {
    const onMeta = BAD_STORY.replace(
      "component:",
      "parameters: { vr: { disable: true } }, component:",
    );
    expect(vrDisableOnMetaBreaks("a.stories.tsx", onMeta)).toHaveLength(1);
    expect(
      vrDisableOnMetaBreaks(
        "a.stories.tsx",
        BAD_STORY.replace(
          "component:",
          "parameters: { vr: {\n disable: true } }, component:",
        ),
      ),
    ).toHaveLength(1);
    expect(
      vrDisableOnMetaBreaks(
        "a.stories.tsx",
        `${BAD_STORY}export const S = { parameters: { vr: { disable: true } } };`,
      ),
    ).toEqual([]);
    expect(
      vrDisableOnMetaBreaks(
        "a.stories.tsx",
        BAD_STORY.replace(
          "component:",
          "// vr: { disable: true }\n component:",
        ),
      ),
    ).toEqual([]);
  });

  it("R42 reports a vr disable with no comment block of four parts above it", () => {
    const full = `  // vr.disable: a live clock in the frame.
  // Repro: open the story twice; the minutes differ.
  // Approved by: @someone / #123
  // Re-evaluate: 2027-01-01
  `;
    const story = (above: string) =>
      `${BAD_STORY}export const S = {\n  parameters: {\n${above}    vr: { disable: true },\n  },\n};\n`;
    expect(vrDisableCommentBreaks("a.stories.tsx", story(""))).toHaveLength(1);
    expect(
      vrDisableCommentBreaks(
        "a.stories.tsx",
        story(full.replace(/.*Approved by.*\n/u, "")),
      ),
    ).toEqual([expect.stringContaining("Approved by:")]);
    expect(
      vrDisableCommentBreaks(
        "a.stories.tsx",
        story(full.replace(/.*Re-evaluate.*\n/u, "")),
      ),
    ).toEqual([expect.stringContaining("Re-evaluate:")]);
    // A one-line `parameters: { vr: { disable: true } }` with a reason only above is red too.
    expect(
      vrDisableCommentBreaks(
        "a.stories.tsx",
        `${BAD_STORY}// vr.disable: x\nexport const S = { parameters: { vr: { disable: true } } };\n`,
      ),
    ).toHaveLength(1);
    expect(vrDisableCommentBreaks("a.stories.tsx", story(full))).toEqual([]);
    // A part that runs over several lines, and a mention inside a comment, are not breaks.
    expect(
      vrDisableCommentBreaks(
        "a.stories.tsx",
        story(full.replace("a live clock", "a live\n  // clock")),
      ),
    ).toEqual([]);
    expect(
      vrDisableCommentBreaks(
        "a.stories.tsx",
        `${BAD_STORY}// vr: { disable: true }\n`,
      ),
    ).toEqual([]);
  });

  it("R43 reports a vr-skip tag with no comment on it and reads a comment above the tag or the export", () => {
    const bare = `${BAD_STORY}export const S = { tags: ["vr-skip"] };\n`;
    expect(vrSkipReasonBreaks("a.stories.tsx", bare)).toHaveLength(1);
    expect(
      vrSkipReasonBreaks(
        "a.stories.tsx",
        `${BAD_STORY}export const S = {\n  args: {},\n  tags: ["vr-skip"],\n};\n`,
      ),
    ).toHaveLength(1);
    // A comment that is not attached (a blank line between) is no reason.
    expect(
      vrSkipReasonBreaks(
        "a.stories.tsx",
        `${BAD_STORY}// about something else\n\nexport const S = { tags: ["vr-skip"] };\n`,
      ),
    ).toHaveLength(1);
    expect(
      vrSkipReasonBreaks(
        "a.stories.tsx",
        `${BAD_STORY}export const S = {\n  // vr-skip: renders nothing.\n  tags: ["vr-skip"],\n};\n`,
      ),
    ).toEqual([]);
    expect(
      vrSkipReasonBreaks(
        "a.stories.tsx",
        `${BAD_STORY}/** Renders nothing.\n * Tagged vr-skip. */\nexport const S = {\n  args: {},\n  tags: ["vr-skip"],\n};\n`,
      ),
    ).toEqual([]);
    expect(
      vrSkipReasonBreaks(
        "a.stories.tsx",
        `/** Docs only. */\nconst meta = { title: "UI/X", tags: ["vr-skip"] };\nexport default meta;\n`,
      ),
    ).toEqual([]);
    // A tag in a comment is no tag, and a story with no vr-skip is not read.
    expect(
      vrSkipReasonBreaks("a.stories.tsx", `${BAD_STORY}// tags: ["vr-skip"]\n`),
    ).toEqual([]);
  });

  it("R183 reports a design-system folder with no test of its own name, and reads one in its folder or in tests/", () => {
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx", "Star.stories.tsx"],
        testsFiles: [],
      }),
    ).toHaveLength(1);
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx"],
        testsFiles: ["Other.test.tsx"],
      }),
    ).toHaveLength(1);
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx", "Star.test.tsx"],
        testsFiles: [],
      }),
    ).toEqual([]);
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx", "Star.test.ts"],
        testsFiles: [],
      }),
    ).toEqual([]);
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx", "useStar.test.ts"],
        testsFiles: [],
      }),
    ).toHaveLength(1);
    expect(
      designSystemTestBreaks({
        name: "Star",
        folderFiles: ["Star.tsx"],
        testsFiles: ["Star.test.tsx"],
      }),
    ).toEqual([]);
  });
});

describe("Storybook and VR source rules, on the real tree", () => {
  // Read once, here: the describe body runs at collection time. The story glob is the
  // one `.storybook/main.ts` registers.
  const storyFiles = globSync("**/*.stories.{js,jsx,mjs,ts,tsx}", {
    cwd: srcDir,
  })
    .sort()
    .map((path) => ({
      path,
      code: readFileSync(resolve(srcDir, path), "utf8"),
    }));
  const mdxFiles = [
    ...globSync("**/*.mdx", { cwd: srcDir }).map((p) => resolve(srcDir, p)),
    ...globSync("**/*.mdx", { cwd: resolve(webDir, ".storybook") }).map((p) =>
      resolve(webDir, ".storybook", p),
    ),
  ].map((path) => ({ path, text: readFileSync(path, "utf8") }));

  it("reads the story files and the MDX files (a scan of nothing proves nothing)", () => {
    expect(storyFiles.length).toBeGreaterThan(100);
    // Every file yields its own meta title in a known group: a fixture's `title:` would not.
    expect(
      storyFiles
        .filter(
          (f) => !STORY_GROUP.test(metaTitle(stripComments(f.code)) ?? ""),
        )
        .map((f) => f.path),
    ).toEqual([]);
    expect(mdxFiles.length).toBeGreaterThanOrEqual(6);
  });

  it("every UI/ and Features/ story file sets tags autodocs on its meta (R38)", () => {
    const breaks = storyFiles
      .map(({ path, code }) => autodocsBreak(path, code))
      .filter((b) => b !== null);
    expect(breaks).toEqual([]);
  });

  it("every design-system component folder has a story titled UI/Name and a barrel line (R39)", () => {
    const folders = componentFolders(
      readdirSync(designSystemDir, { withFileTypes: true }),
    );
    const barrel = readFileSync(resolve(designSystemDir, "index.ts"), "utf8");
    expect(folders.length).toBeGreaterThan(50);
    const breaks = folders.flatMap((name) =>
      designSystemFolderBreaks({
        name,
        barrel,
        stories: readdirSync(resolve(designSystemDir, name))
          .filter((f) => /\.stories\.[jt]sx?$/u.test(f))
          .map((file) => ({
            file,
            title: metaTitle(
              stripComments(
                readFileSync(resolve(designSystemDir, name, file), "utf8"),
              ),
            ),
          })),
      }),
    );
    expect(breaks).toEqual([]);
  });

  it("no .mdx file holds a pipe table (R44)", () => {
    const breaks = mdxFiles.flatMap(({ path, text }) =>
      pipeTableLines(text).map((line) => `${path}:${line}`),
    );
    expect(breaks).toEqual([]);
  });

  it("every Foundation page is one .mdx with a Meta title and no story wrapper (R45)", () => {
    const pages = mdxFiles.filter((f) =>
      f.path.includes("/stories/foundation/"),
    );
    expect(pages.length).toBeGreaterThanOrEqual(6);
    expect(
      pages.flatMap(({ path, text }) => foundationPageBreaks(path, text)),
    ).toEqual([]);
    expect(
      foundationWrapperBreaks(
        storyFiles.map(({ path, code }) => ({
          path,
          title: metaTitle(stripComments(code)),
        })),
      ),
    ).toEqual([]);
  });

  it("the fixture pool equals its manifest, and holds one other image (R148)", () => {
    const poolDir = resolve(webDir, "test/fixtures/images");
    const manifest = manifestFilenames(
      JSON.parse(readFileSync(resolve(poolDir, "manifest.json"), "utf8")),
    );
    const onDisk = trackedIn("test/fixtures/images");
    expect(manifest.length).toBeGreaterThan(10);
    expect(onDisk).toContain(POOL_HAND_PLACED);
    expect(fixturePoolBreaks(onDisk, manifest)).toEqual([]);
  });

  it("every committed VR baseline is named story-id--viewport.png and nothing else lives there (R150)", () => {
    const names = trackedIn("test/vr/__snapshots__");
    expect(names.length).toBeGreaterThan(100);
    expect(names.filter((n) => !BASELINE_NAME.test(n))).toEqual([]);
  });

  it("every committed VR baseline belongs to a story that still captures it (R64)", () => {
    const stories = new Map(
      storyFiles.flatMap(({ code }) => [...storyCaptures(code)]),
    );
    expect(stories.size).toBeGreaterThan(1000);
    expect(
      staleBaselineBreaks(stories, trackedIn("test/vr/__snapshots__")),
    ).toEqual([]);
  });

  it("no Pages/ story carries the vr tag (R188)", () => {
    expect(
      storyFiles.flatMap(({ path, code }) => pagesVrBreaks(path, code)),
    ).toEqual([]);
  });

  it('every story that uses armColdLoadHash carries "!autodocs" (R189)', () => {
    const users = storyFiles.filter(({ code }) =>
      /\barmColdLoadHash\s*\(/u.test(stripComments(code)),
    );
    expect(users.length).toBeGreaterThan(0);
    expect(
      users.flatMap(({ path, code }) => coldLoadBreaks(path, code)),
    ).toEqual([]);
  });

  it("vr disable is never on a story file's meta (R202)", () => {
    const users = storyFiles.filter(({ code }) =>
      VR_DISABLE.test(stripComments(code)),
    );
    expect(users.length).toBeGreaterThan(0);
    expect(
      storyFiles.flatMap(({ path, code }) => vrDisableOnMetaBreaks(path, code)),
    ).toEqual([]);
  });

  it("every vr: { disable: true } has the four-part comment above it (R42)", () => {
    const users = storyFiles.filter(({ code }) =>
      VR_DISABLE.test(stripComments(code)),
    );
    expect(users.length).toBeGreaterThan(0);
    expect(
      storyFiles.flatMap(({ path, code }) =>
        vrDisableCommentBreaks(path, code),
      ),
    ).toEqual([]);
  });

  it("every vr-skip tag has its reason on a comment line (R43)", () => {
    const users = storyFiles.filter(({ code }) =>
      findTagsArrays(stripComments(code)).some(({ tags }) =>
        tags.includes("vr-skip"),
      ),
    );
    expect(users.length).toBeGreaterThan(5);
    expect(
      storyFiles.flatMap(({ path, code }) => vrSkipReasonBreaks(path, code)),
    ).toEqual([]);
  });

  it("every design-system component has a test of its own name in its folder or in tests/ (R183)", () => {
    const folders = componentFolders(
      readdirSync(designSystemDir, { withFileTypes: true }),
    );
    const testsFiles = readdirSync(resolve(designSystemDir, "tests"));
    expect(folders.length).toBeGreaterThan(50);
    expect(
      folders.flatMap((name) =>
        designSystemTestBreaks({
          name,
          folderFiles: readdirSync(resolve(designSystemDir, name)),
          testsFiles,
        }),
      ),
    ).toEqual([]);
  });
});
