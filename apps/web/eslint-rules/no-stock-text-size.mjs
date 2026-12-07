// R89 (apps/web/DESIGN.md → Typography, #3959, #4004): the twelve role steps are the whole ramp. The stock size
// names (`text-xs` to `text-6xl`, which `@theme` pins in globals.css, and `text-7xl` to `text-9xl`, which Tailwind
// ships and `@theme` does not pin) are legacy: no new use. The table skin is the one named use and it is a file
// allow list in `eslint.config.mjs` (`StandingsTable.tsx`, `HtmlTableView.tsx`), not a pattern.
//
// A real rule, not a selector: the old sites are a guarded list in `eslint-suppressions.json`, which counts the
// reports of a rule per file. A selector reports once per string, so `"text-sm"` turned into
// `"text-sm md:text-lg text-2xl"` would keep the count; this rule reports once per stock token, so the count is
// per site. It reads every string literal and template text, not only a `className`.

const SIZES = [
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
  "7xl",
  "8xl",
  "9xl",
];

// A whole class: no `-` or word character around it. A variant (`md:`), `!` and a `/leading` modifier pass.
const STOCK_TEXT_SIZE = new RegExp(
  `(?<![\\w-])text-(?:${SIZES.join("|")})(?![\\w-])`,
  "g",
);

/** @type {import("eslint").Rule.RuleModule} */
export const noStockTextSize = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      stock:
        "`{{token}}` is a stock size, legacy: the twelve role steps (`text-display-*`, `text-body-*`, `text-mono-*`, `text-label*`) are the whole ramp (apps/web/DESIGN.md → The Stock Size Rule). The table skin is the one named use, and it is a file allow list. Old sites are a guarded list in eslint-suppressions.json, counted per site. Rule: #4004, ledger row R89.",
    },
  },
  create: (context) => {
    const check = (node, text) => {
      for (const [token] of text.matchAll(STOCK_TEXT_SIZE))
        context.report({ node, messageId: "stock", data: { token } });
    };
    return {
      Literal: (node) => {
        if (typeof node.value === "string") check(node, node.value);
      },
      // An untagged template is read as the string it makes (`cooked`): in `raw`, a `\n` before `text-sm` is the
      // two characters `\` and `n`, and the `n` hides the class. A tagged template (`String.raw`, `css`) may mean
      // its raw text.
      TemplateElement: (node) => {
        const tagged = node.parent.parent?.type === "TaggedTemplateExpression";
        check(node, (tagged ? node.value.raw : node.value.cooked) ?? "");
      },
    };
  },
};
