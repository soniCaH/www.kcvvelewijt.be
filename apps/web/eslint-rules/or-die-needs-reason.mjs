// R184 (apps/web/CLAUDE.md, #3977): a subject read's `.pipe(Effect.orDie)` carries a one-line comment that says why
// the failure takes the page with it. The rule checks that the comment is there: on the line above the `Effect.orDie`
// token, or after it on the same line. Whether it says why is for review.

/** @type {import("eslint").Rule.RuleModule} */
export const orDieNeedsReason = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      noReason:
        "A subject read's `Effect.orDie` carries a one-line comment on the line above (or after it) saying why the failure takes the page with it. A section read goes through `degradeSection` instead (apps/web/CLAUDE.md). Rule: #3977, ledger row R184.",
    },
  },
  create: (context) => ({
    MemberExpression: (node) => {
      if (
        node.computed ||
        node.object.type !== "Identifier" ||
        node.object.name !== "Effect" ||
        node.property.name !== "orDie"
      )
        return;
      const line = node.loc.start.line;
      const hasReason = context.sourceCode
        .getAllComments()
        .some(
          (comment) =>
            comment.loc.end.line === line - 1 ||
            (comment.loc.start.line === line &&
              comment.range[0] > node.range[0]),
        );
      if (!hasReason) context.report({ node, messageId: "noReason" });
    },
  }),
};
