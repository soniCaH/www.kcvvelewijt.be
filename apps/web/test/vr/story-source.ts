/**
 * Reads a Storybook CSF file as text: the helpers behind
 * `structural-assertions.test.ts` and `story-source-rules.test.ts` (#3972).
 * Text, not an AST, on purpose: every `*.stories.*` file in the tree has one
 * meta object, then flat top-level `export const <Name>` stories.
 */

/**
 * Comment/string-stripping pass borrowed from
 * `apps/web/src/app/__tests__/cross-page-consistency.test.ts`: strips both
 * line and block comments — which could otherwise carry a tag string in a
 * JSDoc example or an explanatory note — while leaving string literals
 * (where a real `tags: [...]` entry lives) untouched.
 */
export const COMMENT_OR_STRING =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

// A quote string ends on its own line, as in JS: a Dutch apostrophe in JSX text
// (`foto's`) opens nothing, so it cannot swallow the code that follows it.
export const stripComments = (code: string): string =>
  code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? "" : token,
  );

/** `code` with every comment turned to spaces and the newlines kept: an offset or a line is the raw file's. */
export const blankComments = (code: string): string =>
  code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? token.replace(/[^\n]/gu, " ") : token,
  );

const STRING_LITERAL =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/g;

export interface TagsArrayMatch {
  /** Offset of the match within the (comment-stripped) source it was found in. */
  index: number;
  tags: string[];
}

/** Every `tags: [...]` array literal in `code`, comment-stripped source
 * expected — `\b` keeps this from matching a differently-named field that
 * merely ends in "tags" (e.g. a hypothetical `storyTags:`). */
export const findTagsArrays = (code: string): TagsArrayMatch[] => {
  // String contents blanked, quotes kept: a `tags: [...]` inside a string value (a
  // description that quotes an example) is not a key.
  const masked = code.replace(
    STRING_LITERAL,
    (t) => t[0]! + "_".repeat(t.length - 2) + t.at(-1)!,
  );
  return Array.from(masked.matchAll(/\btags\s*:\s*\[([^\]]*)\]/g), (match) => ({
    index: match.index,
    // The tag names come from the same span of the original, with its strings intact.
    tags: Array.from(
      code
        .slice(match.index, match.index + match[0].length)
        .matchAll(/["']([^"']+)["']/g),
      (m) => m[1]!,
    ),
  }));
};

/**
 * Approximates Storybook's `combineTags(meta.tags, story.tags)` for one
 * occurrence of a tag at `tagIndex` in comment-stripped `code` — a
 * text-based best effort, not a real CSF/AST parse, built on this repo's
 * established authoring convention: one meta object literal, then flat
 * top-level `export const <Name>` story exports, never nested (every
 * `*.stories.tsx` file in the tree follows this shape).
 *
 * Only the top level of the meta object and of the story object count: a
 * fixture's own `tags: [...]` (an article's tags in `args`) is data, not a
 * Storybook tag. Returns the union of the meta's tags with those of the
 * story block that contains `tagIndex` — the same union `combineTags`
 * performs at runtime.
 */
export const effectiveTagsAt = (
  code: string,
  tagIndex: number,
): Set<string> => {
  const meta = metaTags(code);
  if (tagIndex < metaRegionEnd(code)) return new Set(meta);
  const owner = storyBlocks(code).findLast((b) => b.index <= tagIndex);
  return new Set([...meta, ...(owner ? storyTags(owner.code) : [])]);
};

/** Offset of the first story export: everything before it is the "meta region". */
export const metaRegionEnd = (code: string): number => {
  const first = code.search(/^export const /m);
  return first === -1 ? code.length : first;
};

export interface StoryBlock {
  name: string;
  /** Offset of the block in the whole file. */
  index: number;
  code: string;
}

/** Every top-level `export const <Name>` block after the meta region. */
export const storyBlocks = (code: string): StoryBlock[] => {
  const offset = metaRegionEnd(code);
  const rest = code.slice(offset);
  const starts = Array.from(rest.matchAll(/^export const (\w+)/gm), (m) => ({
    name: m[1]!,
    index: m.index,
  }));
  return starts.map((start, i) => ({
    name: start.name,
    index: offset + start.index,
    code: rest.slice(start.index, starts[i + 1]?.index ?? rest.length),
  }));
};

const TOKEN =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|[{}]/g;

/** The `{...}` object literal that opens at `open`, braces in strings skipped. */
const objectAt = (code: string, open: number): string => {
  const rest = code.slice(open);
  const end = Array.from(rest.matchAll(TOKEN)).reduce<{
    depth: number;
    end: number | null;
  }>(
    (acc, m) => {
      if (acc.end !== null || m[0].length > 1) return acc;
      const depth = acc.depth + (m[0] === "{" ? 1 : -1);
      return depth === 0 ? { depth, end: m.index + 1 } : { ...acc, depth };
    },
    { depth: 0, end: null },
  ).end;
  return rest.slice(0, end ?? rest.length);
};

/** An object literal with every nested `{...}` emptied: only its own keys remain. */
const topLevel = (object: string): string => {
  const cuts = Array.from(object.matchAll(TOKEN)).reduce<{
    depth: number;
    start: number;
    cuts: [number, number][];
  }>(
    (acc, m) => {
      if (m[0].length > 1) return acc;
      if (m[0] === "{") {
        return {
          ...acc,
          depth: acc.depth + 1,
          start: acc.depth === 1 ? m.index : acc.start,
        };
      }
      const depth = acc.depth - 1;
      return depth === 1
        ? { ...acc, depth, cuts: [...acc.cuts, [acc.start, m.index + 1]] }
        : { ...acc, depth };
    },
    { depth: 0, start: 0, cuts: [] },
  ).cuts;
  const joined = cuts.reduce(
    (acc, [start, end]) => ({
      text: `${acc.text}${object.slice(acc.pos, start)}{}`,
      pos: end,
    }),
    { text: "", pos: 0 },
  );
  return joined.text + object.slice(joined.pos);
};

/** The whole meta object literal (`const meta = {...}` or `export default {...}`); "" when there is none. */
export const metaObject = (code: string): string => {
  const m = /(?:\bconst\s+meta\b[^=]*=|\bexport\s+default)\s*\{/.exec(code);
  return m ? objectAt(code, m.index + m[0].length - 1) : "";
};

/** The meta object, top level only: nested objects emptied. */
const metaTop = (code: string): string => topLevel(metaObject(code));

const tagsOf = (top: string): string[] =>
  findTagsArrays(top).flatMap((a) => a.tags);

/** The tags the meta object sets on itself. */
export const metaTags = (code: string): string[] => tagsOf(metaTop(code));

/** The tags a story block sets on its own object (not its `args`). */
export const storyTags = (blockCode: string): string[] => {
  const m = /=\s*(?:\(\s*)?\{/.exec(blockCode);
  return m
    ? tagsOf(topLevel(objectAt(blockCode, m.index + m[0].length - 1)))
    : [];
};

/** The meta object's own `title`; a fixture's `title:` above or inside it never counts. */
export const metaTitle = (code: string): string | undefined =>
  /\btitle\s*:\s*(["'`])([^"'`]+)\1/.exec(metaTop(code))?.[2];
