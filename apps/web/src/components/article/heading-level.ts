/**
 * The shallowest real heading level an article body ever produces (#3188 —
 * review round 2 finding 5). PT `h2` renders via `<QASectionDivider>` as a
 * literal `<h2>` (#2523), and PT `h3` — the ladder's own top rung — renders
 * as a sibling of it at this same level, landing directly under the page's
 * `<h1>`. `QASectionDivider` restates the `<h2>` literal (design-system/ may
 * not import from article/), so change both together. Any inline widget that
 * can appear ANYWHERE in the flow (not tied to the PT subheading ladder —
 * `<QARow>`'s question, `<TransferFactCard>`'s name, `<EventFactInline>`'s
 * title) takes this SAME level rather than a hardcoded `<h2>` literal, so
 * the two can never drift apart if the ladder's top rung ever changes.
 * Capitalised so it can be used directly as a JSX tag (`<TOP_HEADING_LEVEL>`
 * resolves to the string it holds, exactly like a lowercase intrinsic
 * would) — see the `h3` handler in `ArticleBody` for the same pattern.
 */
export const TOP_HEADING_LEVEL = "h2" as const;
