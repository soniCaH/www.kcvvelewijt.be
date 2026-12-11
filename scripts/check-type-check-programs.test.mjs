// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// A tracked TypeScript file that no type-check program reads (#4135). TypeScript's `**` skips a folder
// whose name starts with a dot, so `apps/web/.storybook/next-link.tsx` sat in no program until its
// `include` named `.storybook/**/*.tsx` (#4133), and #3286 had found eight such files by hand. The
// functions are in `type-check-programs.mjs`; each is proven on a bad and a good sample, then the test
// runs `tsgo --listFilesOnly` once per program of every workspace (the programs are read from the
// `type-check` and `build` scripts) and compares them with `git ls-files`, file by file, so a
// `x.test.ts` that shadows an `x.test.tsx` is caught too.
//
// Gaps, one line each: a file counts as checked when any program of its workspace lists it, whatever
// that program's options; a program run by a script other than `type-check` and `build` is not read.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { listTracked } from "./check-doc-paths.mjs";
import { workspaceDirs } from "./repo-rules.mjs";
import {
  ownerOf,
  programsOf,
  repoRelative,
  typeScriptFiles,
  uncheckedFiles,
} from "./type-check-programs.mjs";

const run = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const read = (relPath) => readFileSync(path.join(repoRoot, relPath), "utf8");

const NOT_BUILT_HERE =
  "outside every workspace: `.design-sync/` has its own package.json and build script, not the gate";

// Files no program reads on purpose, one reason each. `scripts/type-check-allow-list.json` pins the keys
// and the ratchet holds that file: an entry added there is red, and a file that gets checked leaves it here.
const UNCHECKED = {
  ".design-sync/entry.ts": NOT_BUILT_HERE,
  ".design-sync/previews/Crest.tsx": NOT_BUILT_HERE,
  ".design-sync/previews/SubjectAvatar.tsx": NOT_BUILT_HERE,
  ".design-sync/previews/_compose.ts": NOT_BUILT_HERE,
  ".design-sync/shims/next-image.tsx": NOT_BUILT_HERE,
  ".design-sync/shims/next-link.tsx": NOT_BUILT_HERE,
  ".design-sync/shims/next-navigation.tsx": NOT_BUILT_HERE,
  ".design-sync/shims/next-script.tsx": NOT_BUILT_HERE,
};

describe("typeScriptFiles", () => {
  it("keeps .ts .tsx .mts .cts and drops declaration files", () => {
    assert.deepEqual(
      typeScriptFiles([
        "a.ts",
        "b.tsx",
        "c.mts",
        "d.cts",
        "e.d.ts",
        "f.d.mts",
        "g.d.cts",
        "h.mjs",
        "i.json",
        "j.test.tsx",
      ]),
      ["a.ts", "b.tsx", "c.mts", "d.cts", "j.test.tsx"],
    );
  });
});

describe("programsOf", () => {
  it("reads every tsgo call of type-check and build, with its -p", () => {
    assert.deepEqual(
      programsOf({
        "type-check":
          "tsgo --noEmit && tsgo --noEmit -p tsconfig.workerd-test.json",
        build: "tsgo --build && tsgo --noEmit --project tsconfig.vitest.json",
      }),
      ["tsconfig.json", "tsconfig.workerd-test.json", "tsconfig.vitest.json"],
    );
  });

  it("reads the tsconfig that follows --build or -b", () => {
    assert.deepEqual(programsOf({ build: "tsgo --build" }), ["tsconfig.json"]);
    assert.deepEqual(programsOf({ build: "tsgo -b tsconfig.build.json" }), [
      "tsconfig.build.json",
    ]);
    assert.deepEqual(
      programsOf({ build: "tsgo --build tsconfig.build.json --verbose" }),
      ["tsconfig.build.json"],
    );
    assert.deepEqual(
      programsOf({
        build: "tsgo --build tsconfig.a.json tsconfig.b.json --verbose",
      }),
      ["tsconfig.a.json", "tsconfig.b.json"],
    );
    assert.deepEqual(programsOf({ build: "tsgo --build --verbose" }), [
      "tsconfig.json",
    ]);
  });

  it("reads nothing from a script that is not a tsgo call", () => {
    assert.deepEqual(
      programsOf({ "type-check": "tsgo --noEmit", build: "sanity build" }),
      ["tsconfig.json"],
    );
    assert.deepEqual(
      programsOf({ build: "pnpm type-check", test: "vitest" }),
      [],
    );
    assert.deepEqual(programsOf({}), []);
  });
});

describe("ownerOf", () => {
  it("takes the deepest workspace above a file", () => {
    const dirs = ["apps/web", "apps/web/inner", "packages/a"];
    assert.equal(ownerOf("apps/web/inner/x.ts", dirs), "apps/web/inner");
    assert.equal(ownerOf("apps/web/x.ts", dirs), "apps/web");
    assert.equal(ownerOf("apps/webby/x.ts", dirs), undefined);
    assert.equal(ownerOf(".design-sync/x.ts", dirs), undefined);
  });
});

describe("uncheckedFiles", () => {
  const dirs = ["apps/web"];
  const tracked = [
    "apps/web/src/a.ts",
    "apps/web/.storybook/next-link.tsx",
    "apps/web/.storybook/main.ts",
    "apps/web/types.d.ts",
    "apps/web/readme.md",
    ".design-sync/entry.ts",
  ];

  it("names a file in a dot folder that no include reaches, and a file outside every workspace", () => {
    const covered = new Map([
      [
        "apps/web",
        new Set(["apps/web/src/a.ts", "apps/web/.storybook/main.ts"]),
      ],
    ]);
    assert.deepEqual(uncheckedFiles({ tracked, dirs, covered }), [
      ".design-sync/entry.ts",
      "apps/web/.storybook/next-link.tsx",
    ]);
  });

  it("passes when every tracked TypeScript file is in a program", () => {
    const covered = new Map([
      [
        "apps/web",
        new Set([
          "apps/web/src/a.ts",
          "apps/web/.storybook/next-link.tsx",
          "apps/web/.storybook/main.ts",
        ]),
      ],
    ]);
    assert.deepEqual(
      uncheckedFiles({
        tracked: tracked.filter((file) => !file.startsWith(".design-sync")),
        dirs,
        covered,
      }),
      [],
    );
  });
});

describe("repoRelative", () => {
  it("keeps the files inside the repo, relative to its root", () => {
    assert.deepEqual(
      [
        ...repoRelative(
          "/repo",
          "/repo/apps/web/a.ts\n/repo/node_modules/x/y.d.ts\n/other/z.ts\n",
        ),
      ],
      ["apps/web/a.ts", "node_modules/x/y.d.ts"],
    );
  });
});

describe("the real tree", () => {
  it("has every tracked TypeScript file in a type-check program, bar the written exceptions", async () => {
    const tracked = listTracked(repoRoot);
    const dirs = workspaceDirs(read("pnpm-workspace.yaml"), tracked);
    assert.ok(dirs.length >= 8, `read ${dirs.length} workspaces`);
    const programs = dirs.flatMap((dir) =>
      programsOf(JSON.parse(read(`${dir}/package.json`)).scripts ?? {}).map(
        (config) => ({ dir, config }),
      ),
    );
    assert.ok(programs.length >= 10, `read ${programs.length} programs`);
    const listed = await Promise.all(
      programs.map(async ({ dir, config }) => {
        const tsgo = path.join(repoRoot, dir, "node_modules/.bin/tsgo");
        assert.ok(existsSync(tsgo), `${dir} has no tsgo; run pnpm install`);
        const { stdout } = await run(tsgo, ["--listFilesOnly", "-p", config], {
          cwd: path.join(repoRoot, dir),
          maxBuffer: 64 * 1024 * 1024,
        });
        return { dir, files: repoRelative(repoRoot, stdout) };
      }),
    );
    const covered = new Map(
      dirs.map((dir) => [
        dir,
        new Set(
          listed
            .filter((entry) => entry.dir === dir)
            .flatMap((entry) => [...entry.files]),
        ),
      ]),
    );
    assert.ok(
      covered.get("apps/web")?.has("apps/web/src/app/layout.tsx"),
      "the apps/web program lists no source file, so the scan read nothing",
    );
    const unchecked = uncheckedFiles({ tracked, dirs, covered });
    assert.deepEqual(
      unchecked.filter((file) => !(file in UNCHECKED)),
      [],
      "in no type-check program: add an include to its tsconfig",
    );
    assert.deepEqual(
      Object.keys(UNCHECKED).filter((file) => !unchecked.includes(file)),
      [],
      "a type-checked file is still on the list: delete its entry and its line in scripts/type-check-allow-list.json",
    );
  });

  it("holds its exceptions in the file the ratchet reads", () => {
    const pin = JSON.parse(read("scripts/type-check-allow-list.json"));
    // The ratchet compares only the groups the merge-base file has, so a second or renamed key would
    // let a file in without a red check.
    assert.deepEqual(Object.keys(pin), [
      "typescript: tracked file in no type-check program",
    ]);
    assert.deepEqual(
      Object.values(pin).flat().sort(),
      Object.keys(UNCHECKED).sort(),
    );
  });
});
