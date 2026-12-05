/**
 * Prose rules of this workspace's README that a script can hold (#3972): R162
 * (a `draftAwareClient` call has its reason in a comment next to it) and R163
 * (a script that writes is a dry run unless `--execute`, defaults to the
 * `staging` dataset and refuses `production` without its
 * `CONFIRM_PRODUCTION_*=yes`). Each rule is a pure check over text, proven on a
 * bad and a good sample, then run over `src/`.
 *
 * Gaps, one line each: R163 reads that the guards are written in the folder, not
 * that they guard the write (`run.test.ts` of `short-links-3573` does that for
 * its folder); a write through an aliased client or a method name outside
 * `WRITE_CALL` is not seen.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const srcDir = resolve(__dirname);

const COMMENT_OR_STRING =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

/** Source without comments; strings stay (`"--execute"` is a string). */
const stripComments = (code: string): string =>
  code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? "" : token,
  );

// ---------------------------------------------------------------------------
// R162: a `draftAwareClient` call has its reason in a comment next to it.
// ---------------------------------------------------------------------------

/** Same-length blanks for each comment: the lines keep their numbers and their code. */
const maskComments = (code: string): string =>
  code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? token.replace(/[^\n]/gu, " ") : token,
  );

/** Same-length blanks for each string literal; line breaks stay. */
const maskStrings = (code: string): string =>
  code.replace(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/gu,
    (token) => token.replace(/[^\n]/gu, " "),
  );

/**
 * The reason is a comment on the call's own line, or the comment lines directly
 * above the statement that holds the call (the other lines of that statement may
 * sit between: three reads in one `Promise.all([...])` share the comment above it).
 * A blank line, or a line that ends a statement or opens a block, ends the search.
 */
const draftAwareCallBreaks = (path: string, code: string): string[] => {
  // An import is not a call: blank it out, keeping the line count.
  const lines = code
    .replace(
      /import\s*(?:type\s*)?\{[^}]*\}\s*from\s*["'][^"']+["'];?/gu,
      (m) => m.replace(/[^\n]/gu, ""),
    )
    .split("\n");
  const masked = maskComments(lines.join("\n")).split("\n");
  // The name counts only in code: a string that says it ("draftAwareClient") is no call.
  const named = maskStrings(masked.join("\n")).split("\n");
  const commentOnly = (i: number) =>
    lines[i]!.trim() !== "" && masked[i]!.trim() === "";
  const trailingComment = (i: number) =>
    masked[i]!.trim() !== "" && lines[i]!.trimEnd() !== masked[i]!.trimEnd();
  const reasonAbove = (j: number): boolean => {
    if (j < 0 || (masked[j]!.trim() === "" && !commentOnly(j))) return false;
    if (commentOnly(j)) return true;
    return /[;{}]\s*$/u.test(masked[j]!) ? false : reasonAbove(j - 1);
  };
  return masked.flatMap((line, i) => {
    // Only code names a call: a name inside a comment is not one, nor is a
    // binding (`= await import(...)`).
    if (
      !/\bdraftAwareClient\b/u.test(named[i]!) ||
      /await import\(/u.test(line)
    ) {
      return [];
    }
    return trailingComment(i) || reasonAbove(i - 1)
      ? []
      : [`${path}:${i + 1}: draftAwareClient with no reason in a comment`];
  });
};

// ---------------------------------------------------------------------------
// R163: a script that writes is a dry run unless `--execute`, defaults to the
// staging dataset and refuses production without CONFIRM_PRODUCTION_*=yes.
// ---------------------------------------------------------------------------

/** A write through the Sanity client: a transaction or patch chain, a create/delete on `client` or `tx`, an asset upload. */
const WRITE_CALL =
  /\.(?:transaction|createOrReplace|createIfNotExists|patch|commit|mutate)\(|\.assets\.upload\(|\b(?:client|tx|\w+Client)\s*\.(?:create|delete)\(/u;

interface OpsFile {
  path: string;
  code: string;
}

/** The folders of `src/` whose scripts write, each with its non-test files. */
const writingFolders = (files: OpsFile[]): Map<string, OpsFile[]> => {
  const folders = new Map<string, OpsFile[]>();
  for (const file of files) {
    const [folder] = file.path.split("/");
    if (folder === "shared" || /\.test\.ts$/u.test(file.path)) continue;
    folders.set(folder!, [...(folders.get(folder!) ?? []), file]);
  }
  for (const [folder, group] of folders) {
    if (!group.some((f) => WRITE_CALL.test(stripComments(f.code)))) {
      folders.delete(folder);
    }
  }
  return folders;
};

const writerBreaks = (folder: string, group: OpsFile[]): string[] => {
  const code = group.map((f) => stripComments(f.code)).join("\n");
  const breaks: string[] = [];
  if (!/["']--execute["']/u.test(code)) {
    breaks.push(`${folder}: writes with no "--execute" switch`);
  }
  if (
    !/["']CONFIRM_PRODUCTION_[A-Z0-9_]+["']|process\.env\.CONFIRM_PRODUCTION_[A-Z0-9_]+|\bCONFIRM_PRODUCTION_[A-Z0-9_]+=yes/u.test(
      code,
    ) ||
    !/["']production["']/u.test(code) ||
    !/["']yes["']/u.test(code)
  ) {
    breaks.push(
      `${folder}: writes with no production guard on CONFIRM_PRODUCTION_*=yes`,
    );
  }
  // Static or dynamic: `reglementen-3911` imports it late, after it sets the dataset.
  if (
    !/(?:from\s*|import\(\s*)["']\.\.\/shared\/sanity-client["']/u.test(code)
  ) {
    breaks.push(
      `${folder}: does not use the shared client, so no staging default`,
    );
  }
  return breaks;
};

/** The shared client reads `SANITY_DATASET` and falls back to staging. */
const stagingDefault = (sharedClient: string): boolean =>
  /process\.env\.SANITY_DATASET\s*\?\?\s*["']staging["']/u.test(
    stripComments(sharedClient),
  );

// ===========================================================================

describe("sanity-ops rules, on known samples", () => {
  it("R162 reports a draftAwareClient call with no comment near it", () => {
    const bare = "const rows = await draftAwareClient.fetch(q);\n";
    expect(draftAwareCallBreaks("a.ts", bare)).toHaveLength(1);
    // The import is not a call.
    expect(
      draftAwareCallBreaks(
        "a.ts",
        `import {\n  client,\n  draftAwareClient,\n} from "../shared/sanity-client";\n${bare}`,
      ),
    ).toHaveLength(1);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        `import { client, draftAwareClient } from "../shared/sanity-client";\n`,
      ),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        `// drafts must be seen: a draft twin\n${bare}`,
      ),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks("a.ts", `/* a draft referrer */\n${bare}`),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        "await draftAwareClient.fetch(q); // draft twin\n",
      ),
    ).toEqual([]);
    // A comment with a finished statement between it and the call, or a blank line, is not next to it.
    expect(
      draftAwareCallBreaks("a.ts", `// reason\nconst x = 1;\n${bare}`),
    ).toHaveLength(1);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        `// reason\nconst f = async () => {\n${bare}`,
      ),
    ).toHaveLength(1);
    // Several reads of one statement share the comment above it.
    expect(
      draftAwareCallBreaks(
        "a.ts",
        "// reason\nconst [a, b] = await Promise.all([\n  draftAwareClient.fetch(q1),\n  draftAwareClient.fetch(q2),\n]);\n",
      ),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        "const [a, b] = await Promise.all([\n  draftAwareClient.fetch(q1),\n]);\n",
      ),
    ).toHaveLength(1);
    expect(draftAwareCallBreaks("a.ts", `// reason\n\n${bare}`)).toHaveLength(
      1,
    );
    // A GROQ line starting with `*` is code, not a comment block.
    expect(
      draftAwareCallBreaks(
        "a.ts",
        'const q = `\n*[_type == "x"]\n`;\nconst rows = await draftAwareClient.fetch(q);\n',
      ),
    ).toHaveLength(1);
    // A multi-line block comment directly above counts.
    expect(
      draftAwareCallBreaks("a.ts", `/**\n * reason\n */\n${bare}`),
    ).toEqual([]);
    // A Dutch apostrophe in text above does not hide the call.
    expect(
      draftAwareCallBreaks("a.ts", `const t = <p>foto's</p>;\n${bare}`),
    ).toHaveLength(1);
    // A late binding of the name is not a call.
    expect(
      draftAwareCallBreaks(
        "a.ts",
        'const { client, draftAwareClient } = await import("../shared/sanity-client");\n',
      ),
    ).toEqual([]);
    // A string that names it is not a call; an uncommented fetch beside it still is.
    expect(
      draftAwareCallBreaks("a.ts", 'console.log("draftAwareClient");\n'),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks("a.ts", "const n = `draftAwareClient`;\n"),
    ).toEqual([]);
    expect(
      draftAwareCallBreaks(
        "a.ts",
        'console.log("draftAwareClient");\nawait draftAwareClient.fetch(q);\n',
      ),
    ).toHaveLength(1);
    // A call that only a comment names is not a call.
    expect(
      draftAwareCallBreaks("a.ts", "// draftAwareClient.fetch(q)\n"),
    ).toEqual([]);
  });

  it("R163 reports a writing script with no --execute switch, no production guard or its own client", () => {
    const good: OpsFile = {
      path: "x-1/apply.ts",
      code: [
        'import { client, dataset } from "../shared/sanity-client";',
        'const EXECUTE = process.argv.includes("--execute");',
        'if (dataset === "production" && process.env.CONFIRM_PRODUCTION_X !== "yes") process.exit(1);',
        "await client.transaction().commit();",
      ].join("\n"),
    };
    const folders = writingFolders([good]);
    expect([...folders.keys()]).toEqual(["x-1"]);
    expect(writerBreaks("x-1", folders.get("x-1")!)).toEqual([]);

    const noExecute = {
      ...good,
      code: good.code.replace('"--execute"', '"--run"'),
    };
    expect(writerBreaks("x-1", [noExecute])).toEqual([
      'x-1: writes with no "--execute" switch',
    ]);
    // A guard that is only in a comment is not a guard.
    const commentedGuard = {
      ...good,
      code: good.code.replace(
        /if \(dataset[^\n]*\n/u,
        "// CONFIRM_PRODUCTION_X=yes\n",
      ),
    };
    expect(writerBreaks("x-1", [commentedGuard])).toHaveLength(1);
    const ownClient = {
      ...good,
      code: good.code.replace("../shared/sanity-client", "./client"),
    };
    expect(writerBreaks("x-1", [ownClient])).toEqual([
      "x-1: does not use the shared client, so no staging default",
    ]);
    // A late `import()` of the shared client counts.
    expect(
      writerBreaks("x-1", [
        {
          ...good,
          code: good.code.replace(
            /import \{ client, dataset \} from ("[^"]+");/u,
            "const { client, dataset } = await import($1);",
          ),
        },
      ]),
    ).toEqual([]);
    // The guards of a folder may sit in two of its files.
    const split: OpsFile[] = [
      {
        path: "x-2/run.ts",
        code: 'import { client } from "../shared/sanity-client";\nawait client.patch("a").set({}).commit();\nif (d === "production" && !confirmed) {}\nconst y = "yes";',
      },
      {
        path: "x-2/apply.ts",
        code: 'const e = process.argv.includes("--execute");\nconst c = process.env.CONFIRM_PRODUCTION_Y === "yes";',
      },
    ];
    expect(writerBreaks("x-2", writingFolders(split).get("x-2")!)).toEqual([]);
  });

  it("R163 sees a write in every call shape and not a read, a test or the shared module", () => {
    const writes = [
      "await client.transaction().commit()",
      'client.patch("a").set({})',
      "tx.createOrReplace(doc)",
      "await client.create(doc)",
      "tx.delete(id)",
      "await client.assets.upload('file', buf)",
      "await publishedClient.create(doc)",
    ];
    for (const w of writes) {
      expect(WRITE_CALL.test(w), w).toBe(true);
    }
    for (const read of [
      "await client.fetch(q)",
      "seen.delete(key)",
      "Object.create(null)",
      "await draftAwareClient.fetch(q)",
    ]) {
      expect(WRITE_CALL.test(read), read).toBe(false);
    }
    const only: OpsFile[] = [
      { path: "r-1/audit.ts", code: "await client.fetch(q);" },
      { path: "r-2/plan.test.ts", code: "client.patch('a').commit();" },
      { path: "shared/sanity-client.ts", code: "client.transaction();" },
    ];
    expect(writingFolders(only).size).toBe(0);
  });

  it("R163 reads the staging default of the shared client", () => {
    expect(
      stagingDefault(
        'export const dataset = process.env.SANITY_DATASET ?? "staging";',
      ),
    ).toBe(true);
    expect(
      stagingDefault(
        'export const dataset = process.env.SANITY_DATASET ?? "production";',
      ),
    ).toBe(false);
    expect(
      stagingDefault("export const dataset = process.env.SANITY_DATASET;"),
    ).toBe(false);
    expect(
      stagingDefault(
        '// process.env.SANITY_DATASET ?? "staging"\nexport const dataset = "production";',
      ),
    ).toBe(false);
  });
});

describe("sanity-ops rules, on the real scripts", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  // Read once, here: the describe body runs at collection time.
  const files: OpsFile[] = walk(srcDir)
    .filter((p) => p.endsWith(".ts"))
    .sort()
    .map((p) => ({
      path: p.slice(srcDir.length + 1),
      code: readFileSync(p, "utf8"),
    }));

  it("every draftAwareClient call has its reason in a comment next to it (R162)", () => {
    const users = files.filter(
      (f) =>
        !/\.test\.ts$/u.test(f.path) &&
        f.path !== "shared/sanity-client.ts" &&
        /\bdraftAwareClient\b/u.test(f.code),
    );
    expect(users.length).toBeGreaterThan(3);
    expect(users.flatMap((f) => draftAwareCallBreaks(f.path, f.code))).toEqual(
      [],
    );
  });

  it("every script that writes is a dry run unless --execute, defaults to staging and refuses production without CONFIRM_PRODUCTION_*=yes (R163)", () => {
    const folders = writingFolders(files);
    // The six writers of today; a seventh is checked the day it lands.
    expect([...folders.keys()].sort()).toEqual([
      "board-2627",
      "cashless-terms-3569",
      "leerplan-link-3568",
      "psd-privacy-cleanup",
      "reglementen-3911",
      "short-links-3573",
    ]);
    expect(
      [...folders].flatMap(([folder, group]) => writerBreaks(folder, group)),
    ).toEqual([]);
    const shared = files.find((f) => f.path === "shared/sanity-client.ts");
    expect(stagingDefault(shared!.code)).toBe(true);
  });
});
