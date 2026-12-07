import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cn, CUSTOM_SIZE_TOKENS, PAPER_SHADOW_TOKENS } from "./cn";

/**
 * The stock Tailwind scale, declared verbatim in the `@theme` block (see
 * `globals.css`'s own comment on why) — `tailwind-merge`'s factory config
 * already files these correctly, so they are not part of `CUSTOM_SIZE_TOKENS`
 * even though they live in the same block as the 12 custom steps.
 */
const STOCK_TEXT_TOKENS = new Set([
  "xs",
  "sm",
  "base",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
]);

/**
 * Derives the custom `--text-*` step names straight from the `@theme` block,
 * the same way `CUSTOM_SIZE_TOKENS`'s own doc comment in `cn.ts` claims to.
 * A modifier declaration (`--text-display-xl--line-height`,
 * `--text-label--letter-spacing`) always contains a literal `--` between the
 * step name and the modifier — filtering those out is what keeps this to
 * exactly the 12 base steps.
 */
const deriveCustomSizeTokensFromGlobalsCss = (): string[] => {
  const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
  const themeStart = css.indexOf("@theme {");
  const themeEnd = css.indexOf("\n}", themeStart);
  const themeBlock = css.slice(themeStart, themeEnd);
  const names = new Set<string>();
  for (const match of themeBlock.matchAll(/--text-([\w-]+?)\s*:/g)) {
    const name = match[1];
    if (!name.includes("--")) names.add(name);
  }
  return [...names].filter((name) => !STOCK_TEXT_TOKENS.has(name)).sort();
};

describe("CUSTOM_SIZE_TOKENS — derived from globals.css, not hand-copied", () => {
  it("matches every custom --text-* step in the @theme block", () => {
    // This is the drift guard the comment above CUSTOM_SIZE_TOKENS promises:
    // add a 13th --text-* step to globals.css without touching this array,
    // and this assertion — not the it.each below, which only ever walks the
    // array it's supposed to be checking — is what fails.
    expect([...CUSTOM_SIZE_TOKENS].sort()).toEqual(
      deriveCustomSizeTokensFromGlobalsCss(),
    );
  });
});

describe("cn — custom font-size tokens", () => {
  it.each(CUSTOM_SIZE_TOKENS)("keeps text-%s beside a text colour", (token) => {
    expect(cn(`text-${token}`, "text-ink")).toBe(`text-${token} text-ink`);
  });

  it("still collapses two genuine sizes to the last one", () => {
    expect(cn("text-body-sm", "text-body-lg")).toBe("text-body-lg");
    expect(cn("text-label", "text-2xl")).toBe("text-2xl");
    expect(cn("text-2xl", "text-label")).toBe("text-label");
  });

  it("still collapses two colours to the last one", () => {
    expect(cn("text-ink", "text-cream")).toBe("text-cream");
  });
});

describe("cn — size-* drops both h-* and w-*", () => {
  it("collapses an explicit h-*/w-* pair to a later size-*", () => {
    // A caller may use `size-[Npx]` in place of `h-[Npx] w-[Npx]` — this is
    // the drift guard: if tailwind-merge ever stops treating `size-*` as
    // conflicting with both axes, this fails instead of silently leaving a
    // stale `h-60 w-60` beside it.
    expect(cn("relative h-60 w-60", "size-[140px]")).toBe(
      "relative size-[140px]",
    );
  });
});

describe("cn — the focus-ring variable survives a merge", () => {
  it("keeps an arbitrary [--focus-ring:…] property next to a background", () => {
    // `CalendarMonth`'s selected cell and the error field chrome set the ring
    // colour with an arbitrary property. It is not a colour utility, so a
    // `bg-*` after it must not drop it.
    expect(cn("[--focus-ring:var(--color-ink)]", "bg-cream")).toBe(
      "[--focus-ring:var(--color-ink)] bg-cream",
    );
  });
});

describe("PAPER_SHADOW_TOKENS — derived from globals.css, not hand-copied", () => {
  it("matches every --shadow-paper-* token", () => {
    const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
    const declared = [
      ...css.matchAll(/^\s*--shadow-(paper-[a-z0-9-]+)\s*:/gm),
    ].map(([, name]) => name);
    expect([...PAPER_SHADOW_TOKENS].sort()).toEqual(declared.sort());
  });
});

describe("cn — shadow-paper-* tokens are shadow sizes", () => {
  it("lets a caller's shadow-none replace a token", () => {
    expect(cn("shadow-paper-xs", "shadow-none")).toBe("shadow-none");
  });

  it.each(PAPER_SHADOW_TOKENS)(
    "replaces shadow-%s with shadow-none and keeps a shadow colour beside it",
    (token) => {
      expect(cn(`shadow-${token}`, "shadow-none")).toBe("shadow-none");
      expect(cn(`shadow-${token}`, "shadow-ink")).toBe(
        `shadow-${token} shadow-ink`,
      );
    },
  );

  it("collapses two tokens to the last one", () => {
    expect(cn("shadow-paper-sm", "shadow-paper-md")).toBe("shadow-paper-md");
  });
});
