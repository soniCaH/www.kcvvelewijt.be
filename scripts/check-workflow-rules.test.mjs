// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The workflow rules of #3973, held by a script: R54 (no `paths` on a workflow that owns a required
// check), R192 (the E2E workflow: pull requests only, the staging dataset), R193 (its path filter equals
// the `web` filter of `ci.yml`), R194 (the three required job names exist, the VR gate needs
// `storybook-build`), R195 (no label gate on VR) and the workflow half of R70 (the baseline bot never
// writes `[skip ci]`). The checks are in `repo-rules.mjs`; each is proven on a bad and a good sample, then
// run over the real workflows (and it has to read some, or it proves nothing). No workflow is run.
//
// Gaps, one line each: a `on:` written as a flow map is read as words, not a tree; a job's `name:` set by
// an expression is not read (the three required names are plain text).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";
import {
  e2eWorkflowBreaks,
  labelGateBreaks,
  REQUIRED_CHECKS,
  requiredJobBreaks,
  runBodies,
  skipCiMarkerBreaks,
  triggerPathBreaks,
  webFilterBreaks,
  workflowJobs,
  workflowTriggers,
} from "./repo-rules.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const tracked = listTracked(repoRoot);
const workflowFiles = tracked.filter((file) =>
  /^\.github\/workflows\/[^/]+\.ya?ml$/u.test(file),
);
const workflows = workflowFiles.map((file) => ({
  file,
  text: readFileSync(path.join(repoRoot, file), "utf8"),
}));
const workflow = (name) =>
  workflows.find(({ file }) => file === `.github/workflows/${name}`).text;

// A workflow with a required job, whose trigger block is the part under test.
const withOn = (on, jobName = "E2E") =>
  `name: X\n\non:\n${on}\n\njobs:\n  e2e:\n    name: ${jobName}\n    runs-on: ubuntu-latest\n    steps: []\n`;

describe("R54 a workflow that owns a required check has no paths filter on its triggers", () => {
  it("reports paths and paths-ignore under any event of such a workflow", () => {
    const bad = (key) =>
      triggerPathBreaks([
        {
          file: "w.yml",
          text: withOn(
            `  pull_request:\n    branches: [main]\n    ${key}:\n      - "docs/**"`,
          ),
        },
      ]);
    assert.equal(bad("paths").length, 1);
    assert.equal(bad("paths-ignore").length, 1);
    // The push trigger counts too.
    assert.equal(
      triggerPathBreaks([
        {
          file: "w.yml",
          text: withOn(
            `  push:\n    paths-ignore: ["**.md"]\n  pull_request:\n    branches: [main]`,
          ),
        },
      ]).length,
      1,
    );
  });

  it("passes a filter-free trigger, a commented-out filter, and a workflow with no required job", () => {
    const clean = withOn(`  pull_request:\n    branches: [main]`);
    assert.deepEqual(triggerPathBreaks([{ file: "w.yml", text: clean }]), []);
    assert.deepEqual(
      triggerPathBreaks([
        {
          file: "w.yml",
          text: withOn(`  pull_request:\n    # paths:\n    branches: [main]`),
        },
      ]),
      [],
    );
    assert.deepEqual(
      triggerPathBreaks([
        {
          file: "knip.yml",
          text: withOn(`  schedule:\n    paths: ["x"]`, "Knip report"),
        },
      ]),
      [],
    );
  });

  it("no workflow that owns a required check filters its triggers by path", () => {
    assert.ok(workflows.length >= 8, `read ${workflows.length} workflows`);
    const owners = workflows.filter(({ text }) =>
      workflowJobs(text).some((job) => REQUIRED_CHECKS.includes(job.name)),
    );
    assert.ok(owners.length >= 2, `${owners.length} workflows own a check`);
    assert.deepEqual(triggerPathBreaks(workflows), []);
  });
});

describe("R192 the E2E workflow triggers on pull requests only and pins the staging dataset", () => {
  const good = `${withOn(`  pull_request:\n    branches: [main]`)}\n    env:\n      NEXT_PUBLIC_SANITY_DATASET: staging\n`;

  it("reports a push trigger, another event, a production dataset and no dataset", () => {
    assert.deepEqual(e2eWorkflowBreaks(good), []);
    assert.equal(
      e2eWorkflowBreaks(
        good.replace(
          "  pull_request:",
          "  push:\n    branches: [main]\n  pull_request:",
        ),
      ).length,
      1,
    );
    assert.equal(
      e2eWorkflowBreaks(
        good.replace(
          "  pull_request:",
          "  workflow_dispatch:\n  pull_request:",
        ),
      ).length,
      1,
    );
    assert.equal(
      e2eWorkflowBreaks(good.replace("staging", "production")).length,
      1,
    );
    assert.equal(
      e2eWorkflowBreaks(good.replace(/NEXT_PUBLIC_SANITY_DATASET.*\n/u, ""))
        .length,
      1,
    );
    // One step pins staging, another does not.
    assert.equal(
      e2eWorkflowBreaks(
        `${good}\n    x:\n      NEXT_PUBLIC_SANITY_DATASET: production\n`,
      ).length,
      1,
    );
    // A commented-out line is not a pin.
    assert.equal(
      e2eWorkflowBreaks(
        good.replace(
          "NEXT_PUBLIC_SANITY_DATASET: staging",
          "# NEXT_PUBLIC_SANITY_DATASET: staging",
        ),
      ).length,
      1,
    );
  });

  it("e2e.yml triggers on pull requests only and pins staging", () => {
    assert.deepEqual(e2eWorkflowBreaks(workflow("e2e.yml")), []);
    assert.deepEqual(workflowTriggers(workflow("e2e.yml")).events, [
      "pull_request",
    ]);
  });
});

describe("the report workflows are never a gate", () => {
  for (const name of ["knip-report.yml", "mutation-report.yml"]) {
    it(`${name} runs on a schedule and by hand only`, () => {
      assert.deepEqual(workflowTriggers(workflow(name)).events, [
        "schedule",
        "workflow_dispatch",
      ]);
    });
  }
});

describe("R193 the E2E path filter equals the web filter of ci.yml", () => {
  const filter = (globs) =>
    `jobs:\n  c:\n    steps:\n      - with:\n          filters: |\n            web:\n${globs
      .map((glob) => `              - "${glob}"`)
      .join("\n")}\n`;
  const ci = filter([
    "apps/web/**",
    "package.json",
    ".github/workflows/ci.yml",
  ]);

  it("reports a glob that only one side has, and a file with no web filter", () => {
    const e2e = filter([
      "apps/web/**",
      "package.json",
      ".github/workflows/e2e.yml",
    ]);
    assert.deepEqual(webFilterBreaks({ ci, e2e }), []);
    const missing = webFilterBreaks({
      ci,
      e2e: filter(["apps/web/**", ".github/workflows/e2e.yml"]),
    });
    assert.deepEqual(missing, [
      "package.json is in the ci.yml web filter, not in e2e.yml",
    ]);
    const extra = webFilterBreaks({
      ci,
      e2e: filter(["apps/web/**", "package.json", "apps/api/**"]),
    });
    assert.deepEqual(extra, [
      "apps/api/** is in the e2e.yml filter, not in ci.yml",
    ]);
    assert.ok(
      webFilterBreaks({ ci, e2e: "jobs: {}\n" }).includes(
        "e2e.yml has 0 `web` filters, not 1",
      ),
    );
  });

  it("each workflow's own file is not compared, and a commented glob is not read", () => {
    assert.deepEqual(
      webFilterBreaks({
        ci: filter(["a/**", ".github/workflows/ci.yml"]),
        e2e: `${filter(["a/**"])}      # - "b/**"\n`,
      }),
      [],
    );
  });

  it("the two real filters are equal", () => {
    assert.deepEqual(
      webFilterBreaks({ ci: workflow("ci.yml"), e2e: workflow("e2e.yml") }),
      [],
    );
  });
});

describe("R194 the three required job names exist and the VR gate needs storybook-build", () => {
  const jobs = (gateNeeds) => [
    {
      text: `jobs:\n  quality-checks:\n    name: Quality Checks + Build\n    needs: [changes]\n  e2e:\n    name: E2E\n  gate:\n    name: VR — Gate\n    needs:\n${gateNeeds}\n`,
    },
  ];

  it("reports a missing job name and a gate that does not need storybook-build", () => {
    assert.deepEqual(
      requiredJobBreaks(
        jobs("      - storybook-build\n      - visual-regression"),
      ),
      [],
    );
    assert.deepEqual(requiredJobBreaks(jobs("      - visual-regression")), [
      "the VR gate job does not need `storybook-build`",
    ]);
    assert.deepEqual(
      requiredJobBreaks([
        {
          text: jobs("      - storybook-build")[0].text.replace(
            "name: E2E",
            "name: End to end",
          ),
        },
      ]),
      ['no job is named "E2E"'],
    );
    // A needs written inline.
    assert.deepEqual(
      requiredJobBreaks([
        {
          text: "jobs:\n  a:\n    name: Quality Checks + Build\n  b:\n    name: E2E\n  g:\n    name: VR — Gate\n    needs: [storybook-build, x]\n",
        },
      ]),
      [],
    );
  });

  it("reads a needs written as one name", () => {
    assert.deepEqual(
      requiredJobBreaks([
        {
          text: "jobs:\n  a:\n    name: Quality Checks + Build\n  b:\n    name: E2E\n  g:\n    name: VR — Gate\n    needs: storybook-build\n",
        },
      ]),
      [],
    );
    assert.deepEqual(
      workflowJobs("jobs:\n  g:\n    name: G\n    needs: 'a'\n")[0].needs,
      ["a"],
    );
  });

  it("reads each job's own needs, not a neighbour's", () => {
    const parsed = workflowJobs(
      "jobs:\n  a:\n    name: A\n    needs: [x]\n  b:\n    name: B\n    needs:\n      - y\n      - z\n    runs-on: u\n  c:\n    name: C\n",
    );
    assert.deepEqual(
      parsed.map(({ id, name, needs }) => [id, name, needs]),
      [
        ["a", "A", ["x"]],
        ["b", "B", ["y", "z"]],
        ["c", "C", []],
      ],
    );
  });

  it("the real workflows have the three names, and the gate needs storybook-build", () => {
    assert.deepEqual(requiredJobBreaks(workflows), []);
    const gate = workflows
      .flatMap(({ text }) => workflowJobs(text))
      .find((job) => job.name === "VR — Gate");
    assert.ok(
      gate.needs.length >= 2,
      `the gate needs ${gate.needs.join(", ")}`,
    );
  });
});

describe("R195 VR triggering has no label gate", () => {
  it("reports a labeled trigger, a labels expression and an unlabeled type", () => {
    assert.equal(
      labelGateBreaks("on:\n  pull_request:\n    types: [labeled]\n").length,
      1,
    );
    assert.equal(
      labelGateBreaks(
        "    if: contains(github.event.pull_request.labels.*.name, 'visual')\n",
      ).length,
      1,
    );
    assert.equal(labelGateBreaks("    types: [unlabeled]\n").length, 1);
  });

  it("passes a workflow that names no label, and a comment that does", () => {
    assert.deepEqual(
      labelGateBreaks("on:\n  pull_request:\n    types: [opened]\n"),
      [],
    );
    assert.deepEqual(
      labelGateBreaks("# there is no `visual` label\non: {}\n"),
      [],
    );
    // A step named after labels, or a plain word, is no gate.
    assert.deepEqual(
      labelGateBreaks(
        "steps:\n  - name: Upload labels\n    run: ./upload.sh labels\n  - name: Create the label\n    run: gh label create x\n",
      ),
      [],
    );
  });

  it("reports the shapes of a label gate, and not a step that is only named after labels", () => {
    assert.equal(
      labelGateBreaks("    if: github.event.label.name == 'visual'\n").length,
      1,
    );
    assert.equal(
      labelGateBreaks(
        "    if: contains(toJSON(github.event.pull_request.labels), 'x')\n",
      ).length,
      1,
    );
    assert.equal(labelGateBreaks("    types: [opened, labeled]\n").length, 1);
  });

  it("ci.yml, which triggers VR, names no label", () => {
    assert.deepEqual(labelGateBreaks(workflow("ci.yml")), []);
  });
});

describe("R70 the baseline bot never writes a skip marker", () => {
  it("reports every marker form, and not one in a comment", () => {
    const flag = (text) => skipCiMarkerBreaks("w.yml", text).length;
    assert.equal(
      flag('git commit -m "chore(vr): update baselines [skip ci]"'),
      1,
    );
    assert.equal(flag("git commit -m 'x [ci skip]'"), 1);
    assert.equal(flag('git commit -m "x [no ci]"'), 1);
    assert.equal(flag("# never add [skip ci] here\ngit commit -m x"), 0);
    assert.equal(flag('git commit -m "chore(vr): update baselines"'), 0);
  });

  it("vr-baseline-update.yml, the bot that commits baselines, has no marker", () => {
    assert.deepEqual(
      skipCiMarkerBreaks(
        "vr-baseline-update.yml",
        workflow("vr-baseline-update.yml"),
      ),
      [],
    );
  });
});

describe("a workflow step that reads pull request text passes it through env, never through an expression in run", () => {
  it("reports an expression inside a run block, and passes one in env", () => {
    assert.deepEqual(
      runBodies(
        "steps:\n  - run: echo ${{ github.event.pull_request.title }}\n",
      ),
      ["echo ${{ github.event.pull_request.title }}"],
    );
    assert.deepEqual(
      runBodies(
        'steps:\n  - env:\n      T: ${{ x }}\n    run: |\n      echo "$T"\n      node a.mjs\n  - name: n\n',
      ),
      ['      echo "$T"\n      node a.mjs'],
    );
  });

  it("ends a run block at the next field of the same step, including a step written with a list marker", () => {
    assert.deepEqual(
      runBodies(
        'steps:\n  - run: |\n      echo "$T"\n    env:\n      T: ${{ github.event.pull_request.title }}\n  - name: n\n',
      ),
      ['      echo "$T"'],
    );
    assert.deepEqual(
      runBodies(
        "steps:\n  - name: n\n    run: |\n      echo ${{ x }}\n    env:\n      T: 1\n",
      ),
      ["      echo ${{ x }}"],
    );
  });

  it("pr-rules.yml has no ${{ }} inside any run, and no paths filter", () => {
    const text = workflow("pr-rules.yml");
    const bodies = runBodies(text);
    assert.ok(bodies.length >= 2, `read ${bodies.length} run bodies`);
    assert.deepEqual(
      bodies.filter((body) => body.includes("${{")),
      [],
    );
    assert.deepEqual(workflowTriggers(text).pathFilters, []);
    assert.ok(text.includes("scripts/check-pr-rules.mjs"));
    // Not a required check: its job is none of the required names.
    assert.deepEqual(
      workflowJobs(text).filter((job) => REQUIRED_CHECKS.includes(job.name)),
      [],
    );
  });
});
