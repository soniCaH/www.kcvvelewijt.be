// R184 (apps/web/CLAUDE.md, #3977): a subject read's `.pipe(Effect.orDie)` carries a one-line comment that says why
// the failure takes the page with it. The rule checks that the comment is there: a comment of its own on the line
// above the `Effect.orDie` token (not the tail of the statement above, and not a directive such as `eslint-disable`
// or `@ts-expect-error`), or after the token on the same line. Whether it says why is for review.

// A directive tells a tool something; it does not tell a reader why.
const DIRECTIVE = /^\s*(eslint[-\s]|@ts-|prettier-ignore|istanbul\s|c8\s|v8\s)/;

/** @type {import("eslint").Rule.RuleModule} */
export const orDieNeedsReason = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      noReason:
        "A subject read's `Effect.orDie` carries a one-line comment of its own on the line above (or after it) saying why the failure takes the page with it. A section read goes through `degradeSection` instead (apps/web/CLAUDE.md). Rule: #3977, ledger row R184.",
    },
  },
  create: (context) => {
    const { sourceCode } = context;
    // The comment starts its line: no token, and no other comment, precedes it there.
    const startsItsLine = (comment) => {
      const before = sourceCode.getTokenBefore(comment, {
        includeComments: true,
      });
      return !before || before.loc.end.line < comment.loc.start.line;
    };
    return {
      MemberExpression: (node) => {
        if (
          node.computed ||
          node.object.type !== "Identifier" ||
          node.object.name !== "Effect" ||
          node.property.name !== "orDie"
        )
          return;
        const line = node.loc.start.line;
        const hasReason = sourceCode
          .getAllComments()
          .filter((comment) => !DIRECTIVE.test(comment.value))
          .some(
            (comment) =>
              (comment.loc.end.line === line - 1 && startsItsLine(comment)) ||
              (comment.loc.start.line === line &&
                comment.range[0] > node.range[0]),
          );
        if (!hasReason) context.report({ node, messageId: "noReason" });
      },
    };
  },
};
