#!/usr/bin/env node
// The module-border check of one workspace (#3966), chained after ESLint in its `lint` script:
// `eslint . && node ../../scripts/check-borders.mjs`. dependency-cruiser reads the one root config
// (`.dependency-cruiser.cjs`) and the one list of known breaks, cruises this workspace's folder only, and
// `check-modules.mjs` adds the two rules it cannot express (where a test sits, sibling modules), and the
// ratchet then checks that no list gained an entry. From the repo root it cruises every workspace
// (`pnpm lint:borders`). What a red line means: `docs/agents/module-borders.md`.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runModules } from "./check-modules.mjs";
import { runRatchet } from "./check-ratchet.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const cwd = process.cwd();
const atRoot = path.relative(repoRoot, cwd) === "";

const cruise = spawnSync(
  process.execPath,
  [
    path.join(
      repoRoot,
      "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
    ),
    ...(atRoot
      ? ["apps", "packages", "scripts/sanity-ops"]
      : [path.relative(repoRoot, cwd)]),
    "--config",
    path.join(repoRoot, ".dependency-cruiser.cjs"),
    "--ts-config",
    atRoot ? "apps/web/tsconfig.json" : "tsconfig.json",
    "--ignore-known",
    path.join(repoRoot, ".dependency-cruiser-known-violations.json"),
    "--output-type",
    "err",
  ],
  { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);

// A workspace run sees only its own breaks, so the rest of the list reads as stale, and the shrink
// command it names would rebuild the shared list from a partial view: only the root run says so.
const output = (text) =>
  text
    .split("\n")
    .filter((line) => atRoot || !/stale known violations/.test(line))
    .join("\n");
process.stdout.write(output(cruise.stdout ?? ""));
process.stderr.write(output(cruise.stderr ?? ""));

// The two module rules depcruise cannot judge: where a test sits, and sibling modules (#3967).
const modulesHold = runModules({ cwd });
const ratchetHolds = runRatchet({ cwd: repoRoot });

if (cruise.status !== 0 || !modulesHold || !ratchetHolds) {
  console.error("\nModule borders: see docs/agents/module-borders.md.");
  process.exit(1);
}
