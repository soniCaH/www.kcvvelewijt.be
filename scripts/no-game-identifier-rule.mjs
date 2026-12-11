// R106 (docs/domain-reference.md, ruled in #3959, built in #4006): the domain word is Match. No identifier holds
// `game`, in any case, outside the raw PSD layer (`apps/api/src/psd/**`), where PSD's own field and type names
// (`PsdGame`, `gameDate`) are the contract with the upstream. Everything past that edge says `match`: the edge
// maps a raw name to a domain one, and a name is never kept for convenience.
// An identifier, a private field and a JSX name are read. A string, a template and a comment are not: the stored
// value `"square-pre-game"` (an old saved story, read back from `localStorage`) stays.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and fails
// silently, so every selector below is a one-line string.

import { builtinRules } from "eslint/use-at-your-own-risk";

const MESSAGE =
  "The domain word is Match: no `game` in an identifier outside the raw PSD layer (`apps/api/src/psd/**`). Name it for the match (`matchId`, `PsdMatchRow`); a raw PSD name is mapped at the PSD edge (docs/domain-reference.md). Rule: #4006, ledger row R106.";

export const NO_GAME = [
  "Identifier[name=/game/i]",
  "PrivateIdentifier[name=/game/i]",
  "JSXIdentifier[name=/game/i]",
].map((selector) => ({ selector, message: MESSAGE }));

/** The rule, to spread into a workspace's `kcvv` plugin object: `rules: { ...NO_DOMAIN_WORD_PLUGIN_RULES, … }`. */
export const NO_DOMAIN_WORD_PLUGIN_RULES = {
  "no-game-identifier": builtinRules.get("no-restricted-syntax"),
};

/**
 * The config block every workspace gets. `kcvv` is the workspace's plugin object; `ignores` is the workspace's
 * allow list (`apps/api` names `src/psd/**`, the raw PSD layer; the other two have none).
 */
export const noDomainWordConfig = ({ kcvv, ignores = [] }) => ({
  files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
  ...(ignores.length > 0 ? { ignores } : {}),
  plugins: { kcvv },
  rules: { "kcvv/no-game-identifier": ["error", ...NO_GAME] },
});

/**
 * The fixture cases of R106, written once: each workspace proves the rule against its own config, so a workspace
 * that stops loading it fails there. A test file is read too, so `file` is also proved at its `.test.ts` twin.
 * @param {{ file: string, cwd?: string, jsx?: boolean, exempt?: string[] }} options `jsx`: also prove a JSX name, at
 * the `.tsx` twin of `file`. `exempt`: the allow-list files, where the first violation must pass.
 */
export const noDomainWordCases = ({ file, cwd, jsx = false, exempt = [] }) => {
  const violations = [
    "const gameId = 1;",
    "const GAME_ID = 1;",
    "const Game = 1;",
    "export const readGames = () => 1;",
    'import { PsdGame } from "./schemas";',
    "type GameRow = { id: number };",
    "const o = { gamesPlayed: 1 };",
    "const o = { game: 1 };",
    "const a = row.gameDate;",
    "class A { #game = 1; }",
    "function* gameRows() {}",
  ];
  const allowed = [
    "const matchId = 1;",
    "const o = { matchesPlayed: 1 };",
    // The stored value of an old saved story: a string, never an identifier.
    'const kind = "square-pre-game";',
    'const o = { "game": 1 };',
    "const s = `game-${id}`;",
    "// the PSD calls a match a game\nconst a = 1;",
    // A word that holds the letters apart.
    "const engagement = 1;",
  ];
  const jsxViolations = [
    "const A = () => <p gameId={1}>x</p>;",
    "const A = () => <Game />;",
  ];
  const jsxAllowed = [
    'const A = () => <p className="game">x</p>;',
    "const A = () => <Match />;",
  ];
  // The same file path as a test: a path the replace does not change would lint one file twice.
  const twin = (path) => {
    const result = path.replace(/(\.[cm]?[jt]sx?)$/u, ".test$1");
    if (result === path) throw new Error(`no test twin for ${path}`);
    return result;
  };
  const base = {
    rule: "kcvv/no-game-identifier",
    ...(cwd ? { cwd } : {}),
  };
  const jsxFile = file.replace(/\.ts$/u, ".tsx");
  return [
    { ...base, file, violations, allowed, ...(exempt.length > 0 ? { exempt } : {}) },
    { ...base, file: twin(file), violations, allowed },
    ...(jsx
      ? [
          {
            ...base,
            file: jsxFile,
            violations: jsxViolations,
            allowed: jsxAllowed,
          },
          {
            ...base,
            file: twin(jsxFile),
            violations: jsxViolations,
            allowed: jsxAllowed,
          },
        ]
      : []),
  ];
};
