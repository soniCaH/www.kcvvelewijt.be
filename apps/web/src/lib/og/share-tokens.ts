/**
 * Retro-terrace-fanzine design tokens for the /share Instagram templates.
 *
 * These mirror the global `@theme` tokens in `apps/web/src/app/globals.css`
 * (Phase 9 §5 colour map). They are duplicated here as concrete literals on
 * purpose: the templates are captured client-side with `html-to-image`, which
 * inlines computed styles — keeping concrete values (not `var(--…)`) inline is
 * the proven, capture-safe pattern for this surface. Reference tokens by name
 * (`TOKENS.jerseyDeep`) — never hard-code a raw hex inside a template.
 */
export const TOKENS = {
  cream: "#f5f1e6",
  creamSoft: "#ede8da",
  creamDeep: "#e1d7bf",
  ink: "#0a0a0a",
  inkSoft: "#1f1f1f",
  inkMuted: "#6b6b6b",
  jersey: "#4acf52",
  jerseyDeep: "#007c46",
  jerseyDeepDark: "#133d28",
  /** `--color-jersey-bright` — the Jeugdwerking event fill. */
  jerseyBright: "#22c55e",
  warm: "#f0c264",
  /** `--color-card-red` — the "brick" accent for negative sentiment. */
  brick: "#c93f1c",
  paperEdge: "#d9d2bd",
} as const;
