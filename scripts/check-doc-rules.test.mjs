// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The document and config rules of #4009, held by a script: R52 (turbo.json), R61 (the glossary), R158
// (the GA4 guide), R159 (a `file:line` reference in a checked document) and R169 (the Node floor). The checks are pure functions in `doc-rules.mjs`;
// each is proven on a bad and a good sample, then run over the real tree, and the scan has to read
// files, or it proves nothing. Dated and locked documents are not read (`check-doc-paths` skips them; R159 holds the old breaks of two more on a guarded list).
//
// Gaps, one line each: R158 reads a name in backticks, so a name written without them is not read, and
// "exists in the code" means a string literal in a non-test source file of `apps/web/src`; R159
// takes every backticked name on the line of the reference as the claim, and one of them must be on the cited line.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ga4OwnNames,
  legacyDataLayerVariables,
  params,
} from "./analytics-taxonomy.mjs";
import { isChecked, listTracked } from "./check-doc-paths.mjs";
import {
  glossaryBreaks,
  glossaryEntries,
  guideBreaks,
  headingSlug,
  lineRefBreaks,
  nodeFloorBreaks,
  turboTaskBreaks,
} from "./doc-rules.mjs";
import { withoutJsComments, workspaceDirs } from "./repo-rules.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const read = (relPath) => readFileSync(path.join(repoRoot, relPath), "utf8");
const tracked = listTracked(repoRoot);
const jsonc = (relPath) =>
  JSON.parse(withoutJsComments(read(relPath)).replace(/,(\s*[}\]])/gu, "$1"));

// A script that is a task in one workspace and is never run through Turbo, with the reason. The keys are
// the file `scripts/turbo-task-allow-list.json`, which the ratchet holds: a new one is red there.
const NEVER_THROUGH_TURBO = {
  deploy:
    "never run through Turbo: CI runs `pnpm --filter … run deploy` for one workspace, and an unfiltered `turbo run deploy` would ship the production worker",
};

describe("R52 turbo.json has a task for every workspace script", () => {
  const web = {
    name: "@kcvv/web",
    scripts: { build: "next build", dev: "next dev" },
  };
  const lib = {
    name: "@kcvv/lib",
    scripts: { build: "tsgo --noEmit", test: "vitest run" },
  };

  it("reports a script that is a task elsewhere, a task with no script and a source-only build without outputs", () => {
    const rootTasks = {
      build: { outputs: ["dist/**"] },
      dev: {},
      "@kcvv/gone#build": {},
    };
    const workspaces = [
      web,
      lib,
      { name: "@kcvv/api", scripts: { deploy: "wrangler deploy" } },
      { name: "@kcvv/studio", scripts: { deploy: "sanity deploy" } },
    ];
    assert.deepEqual(
      turboTaskBreaks({
        workspaces,
        rootTasks: { ...rootTasks, "@kcvv/studio#deploy": {} },
      }),
      [
        "@kcvv/api: script `deploy` is a task elsewhere and has no entry here",
        "turbo.json: `@kcvv/gone#build` names a script that does not exist",
        "@kcvv/lib: a build that only type-checks needs `@kcvv/lib#build` with `outputs: []`",
      ],
    );
  });

  it("reads the whole build: a type-check followed by an emitting step is not source-only, and a generic empty outputs counts", () => {
    const emitting = {
      name: "@kcvv/emit",
      scripts: { build: "tsgo --noEmit && vite build" },
    };
    assert.deepEqual(
      turboTaskBreaks({
        workspaces: [emitting],
        rootTasks: { build: { outputs: ["dist/**"] } },
      }),
      [],
    );
    const typeOnly = {
      name: "@kcvv/types",
      scripts: { build: "tsgo --noEmit" },
    };
    assert.deepEqual(
      turboTaskBreaks({
        workspaces: [typeOnly],
        rootTasks: { build: { outputs: [] } },
      }),
      [],
    );
    assert.equal(
      turboTaskBreaks({
        workspaces: [typeOnly],
        rootTasks: { build: { outputs: ["dist/**"] } },
      }).length,
      1,
    );
  });

  it("does not read another shell operator as a type-check, and resolves a package's outputs like Turbo", () => {
    const build = (script) => ({ name: "@kcvv/b", scripts: { build: script } });
    const rootTasks = { build: { outputs: ["dist/**"] } };
    const breaks = (script, extra = {}) =>
      turboTaskBreaks({ workspaces: [build(script)], rootTasks, ...extra });
    // Compound commands it cannot read are not source-only, so dist/** is expected and there is no break.
    [
      "tsgo --noEmit; vite build",
      "tsgo --noEmit || vite build",
      "tsgo --noEmit | tee x",
      "tsgo --noEmit & vite build",
    ].forEach((script) => assert.deepEqual(breaks(script), [], script));
    assert.equal(breaks("tsgo --noEmit").length, 1);
    // A package's own turbo.json lists none: it inherits dist/**. It lists its own: those win.
    // `$TURBO_EXTENDS$` stands for the root's.
    const own = (outputs) => [
      { name: "@kcvv/b", tasks: { build: outputs ? { outputs } : {} } },
    ];
    assert.equal(
      breaks("tsgo --noEmit", { ownTasks: own(undefined) }).length,
      1,
    );
    assert.deepEqual(breaks("tsgo --noEmit", { ownTasks: own([]) }), []);
    assert.equal(
      breaks("tsgo --noEmit", { ownTasks: own(["$TURBO_EXTENDS$"]) }).length,
      1,
    );
    // A root `pkg#build` entry replaces the generic task: no outputs key means no outputs.
    assert.deepEqual(
      turboTaskBreaks({
        workspaces: [build("tsgo --noEmit")],
        rootTasks: { ...rootTasks, "@kcvv/b#build": {} },
      }),
      [],
    );
  });

  it("lets a script on the allow list be a task in one workspace only", () => {
    const workspaces = [
      { name: "@kcvv/api", scripts: { deploy: "wrangler deploy" } },
      { name: "@kcvv/studio", scripts: { deploy: "sanity deploy" } },
    ];
    const rootTasks = { "@kcvv/studio#deploy": {} };
    assert.equal(turboTaskBreaks({ workspaces, rootTasks }).length, 1);
    assert.deepEqual(
      turboTaskBreaks({ workspaces, rootTasks, allowed: ["deploy"] }),
      [],
    );
  });

  it("reads a workspace's own turbo.json, and accepts a source-only build with empty outputs", () => {
    assert.deepEqual(
      turboTaskBreaks({
        workspaces: [web, lib],
        rootTasks: {
          build: { outputs: ["dist/**"] },
          dev: {},
          test: {},
          "@kcvv/lib#build": { outputs: [] },
        },
        ownTasks: [{ name: "@kcvv/lib", tasks: { test: { outputs: [] } } }],
      }),
      [],
    );
    // An own task for a script the workspace lacks is as stale as a root one.
    assert.deepEqual(
      turboTaskBreaks({
        workspaces: [web],
        rootTasks: { build: {} },
        ownTasks: [{ name: "@kcvv/web", tasks: { lint: {} } }],
      }),
      ["turbo.json: `@kcvv/web#lint` names a script that does not exist"],
    );
  });

  it("the allow list of scripts never run through Turbo is the file the ratchet holds", () => {
    const pin = JSON.parse(read("scripts/turbo-task-allow-list.json"));
    // The ratchet compares only the groups the merge-base file has, so a second or renamed key would
    // let a script in without a red check.
    assert.deepEqual(Object.keys(pin), [
      "turbo: script never run through Turbo",
    ]);
    assert.deepEqual(
      Object.values(pin).flat().sort(),
      Object.keys(NEVER_THROUGH_TURBO).sort(),
    );
  });

  it("every workspace script that is a task somewhere has a task, and a source-only build has no outputs", () => {
    const dirs = workspaceDirs(read("pnpm-workspace.yaml"), tracked);
    const workspaces = dirs.map((dir) => ({
      dir,
      ...(({ name, scripts }) => ({ name, scripts: scripts ?? {} }))(
        JSON.parse(read(`${dir}/package.json`)),
      ),
    }));
    assert.ok(workspaces.length >= 8, `read ${workspaces.length} workspaces`);
    const ownTasks = workspaces
      .filter(({ dir }) => tracked.includes(`${dir}/turbo.json`))
      .map(({ dir, name }) => ({
        name,
        tasks: jsonc(`${dir}/turbo.json`).tasks ?? {},
      }));
    assert.ok(ownTasks.length >= 1, "read no workspace turbo.json");
    assert.deepEqual(
      turboTaskBreaks({
        workspaces,
        rootTasks: jsonc("turbo.json").tasks,
        ownTasks,
        allowed: Object.keys(NEVER_THROUGH_TURBO),
      }),
      [],
    );
  });
});

describe("R61 a glossary term has its section in the domain reference", () => {
  const reference =
    "## Core\n\n### Match Status\n\n### Youth (Jeugd)\n\n```bash\n# Not A Heading\n```\n";

  it("reads a heading as an anchor, with its parentheses and backticks dropped", () => {
    assert.equal(headingSlug("Share Tool (`/share`)"), "share-tool-share");
    assert.equal(
      headingSlug("BFF (Backend For Frontend)"),
      "bff-backend-for-frontend",
    );
  });

  it("reports a term with no section and no link, and accepts a heading, a prefix of one and a link to a parent", () => {
    const glossary = [
      "**Match Status**:\nThe lifecycle.\n",
      "**Youth**:\nThe section. [Details](docs/domain-reference.md#youth-jeugd).\n",
      "**Box**:\nOne position.\n",
      "**Not A Heading**:\nIt is inside a code fence.\n",
      "**Ghost**:\nLinks to nothing real. [Details](docs/domain-reference.md#missing).\n",
    ].join("\n");
    assert.deepEqual(
      glossaryEntries(glossary).map((entry) => entry.term),
      ["Match Status", "Youth", "Box", "Not A Heading", "Ghost"],
    );
    assert.deepEqual(glossaryBreaks(glossary, reference), [
      "GLOSSARY.md: Box has no section in the domain reference and links to none",
      "GLOSSARY.md: Not A Heading has no section in the domain reference and links to none",
      "GLOSSARY.md: Ghost has no section in the domain reference and links to none",
    ]);
  });

  it("every term of GLOSSARY.md has a section or a link to a section of the domain reference", () => {
    assert.ok(glossaryEntries(read("GLOSSARY.md")).length >= 50);
    assert.deepEqual(
      glossaryBreaks(read("GLOSSARY.md"), read("docs/domain-reference.md")),
      [],
    );
  });
});

describe("R169 the Node floor in the README equals engines.node and .nvmrc", () => {
  it("reports a README, an .nvmrc or an engines field that disagrees", () => {
    const ok = {
      readme: "- Node.js 24+\n",
      engines: ">=24",
      nvmrc: "24.22.3\n",
    };
    assert.deepEqual(nodeFloorBreaks(ok), []);
    assert.deepEqual(nodeFloorBreaks({ ...ok, readme: "- Node.js 20+\n" }), [
      "README.md says Node.js 20+, engines.node says >=24",
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, nvmrc: "22\n" }), [
      ".nvmrc pins Node 22, engines.node says >=24",
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, nvmrc: "v24" }), []);
    // An empty file or an alias names no major: a diagnostic, not a skip.
    assert.deepEqual(nodeFloorBreaks({ ...ok, nvmrc: "\n" }), [
      '.nvmrc "" names no Node major (24, v24 or 24.1.0)',
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, nvmrc: "lts/*" }), [
      '.nvmrc "lts/*" names no Node major (24, v24 or 24.1.0)',
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, nvmrc: "22.1.0" }), [
      ".nvmrc pins Node 22, engines.node says >=24",
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, readme: "no floor" }), [
      "README.md names no `Node.js N+` floor",
    ]);
    assert.deepEqual(nodeFloorBreaks({ ...ok, engines: "24.x" }), [
      'engines.node "24.x" is not ">=N"',
    ]);
  });

  it("the README floor is the engines.node floor and the .nvmrc major", () => {
    assert.deepEqual(
      nodeFloorBreaks({
        readme: read("README.md"),
        engines: JSON.parse(read("package.json")).engines.node,
        nvmrc: read(".nvmrc"),
      }),
      [],
    );
  });
});

describe("R158 every event and parameter the GA4 guide names exists", () => {
  const taxonomy = [
    { parameterName: "view", displayName: "View" },
    { parameterName: "member_id", displayName: "Member ID hashed" },
  ];
  const literals = new Set(["organigram_view_changed"]);
  const outside = [...ga4OwnNames, ...legacyDataLayerVariables];

  it("reports a name the code and the taxonomy lack, and a dimension label that is not the taxonomy's", () => {
    const guide = [
      "| Dimension name | Event parameter | Where |",
      "| -------------- | --------------- | ----- |",
      "| Organigram view | `view` | `organigram_view_changed` |",
      "| Member ID hashed | `member_id` | `homepage_match_widget_clicked` |",
      "",
    ].join("\n");
    assert.deepEqual(
      guideBreaks({ guide, params: taxonomy, literals, outside }),
      [
        'guide labels `view` "Organigram view", the taxonomy says "View"',
        "guide names `homepage_match_widget_clicked`, which neither the code nor the taxonomy has",
      ],
    );
  });

  it("reports a parameter of the dimension table that the taxonomy does not list, a typo included", () => {
    const row = (param) => `| View | \`${param}\` | Organigram events |`;
    assert.deepEqual(
      guideBreaks({ guide: row("veiw"), params: taxonomy, literals, outside }),
      [
        "guide's dimension table names `veiw`, which the taxonomy does not list",
      ],
    );
    assert.deepEqual(
      guideBreaks({ guide: row("view"), params: taxonomy, literals, outside }),
      [],
    );
  });

  it("accepts a name the code or the taxonomy holds, a GA4 built-in and a legacy variable, and skips a code fence", () => {
    const guide = [
      "| View | `view` | `organigram_view_changed`, `file_download`, `target_id` |",
      "```text",
      "`fenced_name_here`",
      "```",
      "",
    ].join("\n");
    assert.deepEqual(
      guideBreaks({ guide, params: taxonomy, literals, outside }),
      [],
    );
  });

  it("the guide names only events and parameters that exist, with the taxonomy's labels", () => {
    const literalsInCode = new Set(
      tracked
        .filter((file) => /^apps\/web\/src\/.*\.tsx?$/u.test(file))
        .filter((file) => !/\.(?:test|stories|mocks)\.tsx?$/u.test(file))
        .filter((file) => !file.includes("/__tests__/"))
        .flatMap((file) =>
          Array.from(
            read(file).matchAll(/["'`]([a-z][a-z0-9]*(?:_[a-z0-9]+)+)["'`]/gu),
            (match) => match[1],
          ),
        ),
    );
    assert.ok(
      literalsInCode.size > 100,
      `read ${literalsInCode.size} literals`,
    );
    assert.deepEqual(
      guideBreaks({
        guide: read("docs/analytics-ga4-setup.md"),
        params,
        literals: literalsInCode,
        outside: [...ga4OwnNames, ...legacyDataLayerVariables],
      }),
      [],
    );
  });
});

// Not read: the ledger cites the line a rule came from, in a row that names no line of code.
const LINE_REFS_NOT_READ = ["docs/agents/prose-rules-ledger.md"];

// Old breaks of two design maps that cite the code as it was on the day they were written. A guarded list the
// ratchet holds (`scripts/line-ref-breaks.json`): a break that is not on it is red, a break that is gone must
// leave it, and an entry added to it is red in the ratchet. A path that ends two tracked files is written
// without its candidates, which change whenever a page is added.
const GUARDED_LINE_REFS = JSON.parse(read("scripts/line-ref-breaks.json"));
const guardedForm = (file, message) =>
  message.slice(file.length + 2).replace(/ is ambiguous:.*/u, " is ambiguous");

describe("R159 a file:line reference points at the line that holds what it names", () => {
  const files = {
    "apps/web/src/A.tsx": ["const a = 1;", 'trackEvent("a_click");', ""],
  };
  const check = (text) =>
    lineRefBreaks({
      file: "docs/g.md",
      text,
      tracked: Object.keys(files),
      linesOf: (file) => files[file],
    });

  it("reports a line that does not hold the name, a range that misses it, a line past the end and a file that is not tracked", () => {
    assert.deepEqual(check("| `a_click` | `A.tsx:1` |"), [
      "docs/g.md: `A.tsx:1` does not hold a_click",
    ]);
    assert.deepEqual(
      check("The click `a_click` is at `apps/web/src/A.tsx:3-3`."),
      ["docs/g.md: `apps/web/src/A.tsx:3-3` does not hold a_click"],
    );
    assert.deepEqual(check("See `A.tsx:9`."), [
      "docs/g.md: `A.tsx:9` is past the end of the file (3 lines)",
    ]);
    assert.deepEqual(check("See `B.tsx:2`."), [
      "docs/g.md: `B.tsx:2` names a file that is not tracked",
    ]);
  });

  it("reports line 0, a backwards range, a comma list with a line past the end, and a path that ends two tracked files", () => {
    assert.deepEqual(check("See `A.tsx:0`."), [
      "docs/g.md: `A.tsx:0` is not a line range",
    ]);
    assert.deepEqual(check("See `A.tsx:3-1`."), [
      "docs/g.md: `A.tsx:3-1` is not a line range",
    ]);
    assert.deepEqual(check("The click `a_click` is on `A.tsx:2,99`."), [
      "docs/g.md: `A.tsx:2,99` is past the end of the file (3 lines)",
    ]);
    const two = lineRefBreaks({
      file: "docs/g.md",
      text: "See `page.tsx:1`.",
      tracked: ["apps/web/src/a/page.tsx", "apps/web/src/b/page.tsx"],
      linesOf: () => ["x"],
    });
    assert.deepEqual(two, [
      "docs/g.md: `page.tsx:1` is ambiguous: apps/web/src/a/page.tsx, apps/web/src/b/page.tsx",
    ]);
  });

  it("reads a name as a whole identifier, not as the start of a longer one", () => {
    const longer = {
      "apps/web/src/A.tsx": ['trackEvent("a_click_extra");'],
    };
    const result = lineRefBreaks({
      file: "docs/g.md",
      text: "The `a_click` event is at `A.tsx:1`.",
      tracked: Object.keys(longer),
      linesOf: (file) => longer[file],
    });
    assert.deepEqual(result, ["docs/g.md: `A.tsx:1` does not hold a_click"]);
    assert.deepEqual(check("The `a_click` event is at `A.tsx:2`."), []);
  });

  it("takes the event names as the claim and a file name as none", () => {
    // `A.tsx` is a file name, and `kalender` is a word on the line: only `a_click` is the claim.
    assert.deepEqual(check("See `A.tsx` at `A.tsx:2`."), []);
    assert.deepEqual(
      check("The `kalender` panel sends `a_click` at `A.tsx:2`."),
      [],
    );
    assert.deepEqual(check("The `const` panel sends `a_click` at `A.tsx:1`."), [
      "docs/g.md: `A.tsx:1` does not hold a_click",
    ]);
  });

  it("accepts the line that holds the name, a range that covers it, a line that names nothing and a fenced block", () => {
    assert.deepEqual(check("| `a_click` | `A.tsx:2` |"), []);
    assert.deepEqual(
      check("`a_click` is sent at `apps/web/src/A.tsx:1-2`"),
      [],
    );
    assert.deepEqual(check("It is at `A.tsx:1`."), []);
    assert.deepEqual(check("```text\n`a_click` at `A.tsx:1`\n```"), []);
  });

  it("the old breaks of the two dated design maps are the guarded list, no more and no fewer", () => {
    const cache = new Map();
    const linesOf = (file) => {
      if (!cache.has(file)) cache.set(file, read(file).split("\n"));
      return cache.get(file);
    };
    const found = Object.fromEntries(
      Object.keys(GUARDED_LINE_REFS).map((file) => [
        file,
        [
          ...new Set(
            lineRefBreaks({ file, text: read(file), tracked, linesOf }).map(
              (message) => guardedForm(file, message),
            ),
          ),
        ].sort(),
      ]),
    );
    assert.ok(Object.keys(found).length >= 2, "no guarded document");
    assert.deepEqual(found, GUARDED_LINE_REFS);
  });

  it("every backticked file:line reference of a checked document points at a line that holds what its sentence names", () => {
    const docs = tracked
      .filter(isChecked)
      .filter((file) => !LINE_REFS_NOT_READ.includes(file))
      .filter((file) => !(file in GUARDED_LINE_REFS))
      .map((file) => ({ file, text: read(file) }));
    const refs = docs.filter(({ text }) => /`[^`\n]+\.[a-z]+:\d+/u.test(text));
    assert.ok(refs.length >= 2, "no document cites a line");
    const cache = new Map();
    const linesOf = (file) => {
      if (!cache.has(file)) cache.set(file, read(file).split("\n"));
      return cache.get(file);
    };
    assert.deepEqual(
      docs.flatMap(({ file, text }) =>
        lineRefBreaks({ file, text, tracked, linesOf }),
      ),
      [],
    );
  });
});
