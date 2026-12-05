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
  /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

export const stripComments = (code: string): string => {
  return code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? "" : token,
  );
};

export interface TagsArrayMatch {
  /** Offset of the match within the (comment-stripped) source it was found in. */
  index: number;
  tags: string[];
}

/** Every `tags: [...]` array literal in `code`, comment-stripped source
 * expected — `\b` keeps this from matching a differently-named field that
 * merely ends in "tags" (e.g. a hypothetical `storyTags:`). */
export const findTagsArrays = (code: string): TagsArrayMatch[] => {
  const arrays: TagsArrayMatch[] = [];
  const re = /\btags\s*:\s*\[([^\]]*)\]/g;
  for (const match of code.matchAll(re)) {
    const tags = Array.from(
      match[1]!.matchAll(/["']([^"']+)["']/g),
      (m) => m[1]!,
    );
    arrays.push({ index: match.index, tags });
  }
  return arrays;
};

/**
 * Approximates Storybook's `combineTags(meta.tags, story.tags)` for one
 * occurrence of a tag at `tagIndex` in comment-stripped `code` — a
 * text-based best effort, not a real CSF/AST parse, built on this repo's
 * established authoring convention: one meta object literal, then flat
 * top-level `export const <Name>` story exports, never nested (every
 * `*.stories.tsx` file in the tree follows this shape).
 *
 * Splits the file at the first top-level `export const` into a "meta
 * region" (everything before — where `const meta = {...}` or an inline
 * `export default { ... } satisfies Meta<...>` lives) and a "stories
 * region", further split at each subsequent `export const` boundary so
 * every story owns only the tags array(s) inside its own block. Returns
 * the union of the meta region's tags with whichever block contains
 * `tagIndex` — the same union `combineTags` performs at runtime.
 */
export const effectiveTagsAt = (
  code: string,
  tagIndex: number,
): Set<string> => {
  const firstExportConst = code.search(/^export const /m);
  const metaRegionEnd =
    firstExportConst === -1 ? code.length : firstExportConst;
  const metaTags = findTagsArrays(code.slice(0, metaRegionEnd)).flatMap(
    (a) => a.tags,
  );

  if (tagIndex < metaRegionEnd) {
    // Declared on the meta object itself — every story in the file inherits it.
    return new Set(metaTags);
  }

  const storiesRegion = code.slice(metaRegionEnd);
  const relativeIndex = tagIndex - metaRegionEnd;
  const boundaries = Array.from(
    storiesRegion.matchAll(/^export const /gm),
    (m) => m.index!,
  );
  const owner = boundaries.findLastIndex((b) => b <= relativeIndex);
  const blockStart = owner === -1 ? 0 : boundaries[owner]!;
  const blockEnd =
    owner === -1
      ? storiesRegion.length
      : (boundaries[owner + 1] ?? storiesRegion.length);
  const ownTags = findTagsArrays(
    storiesRegion.slice(blockStart, blockEnd),
  ).flatMap((a) => a.tags);

  return new Set([...metaTags, ...ownTags]);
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

/** The meta object's `title`, read from the meta region only. */
export const metaTitle = (code: string): string | undefined => {
  return /\btitle\s*:\s*(["'`])([^"'`]+)\1/.exec(
    code.slice(0, metaRegionEnd(code)),
  )?.[2];
};
