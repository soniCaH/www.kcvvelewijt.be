/**
 * The root file of `components/layout` that reaches `MatchStripSlot`
 * (docs/agents/module-borders.md). It is not in `./index.ts` on purpose: that
 * barrel goes to the browser bundle, and the slot is a server-only render
 * chain (see the note there).
 */
export { MatchStripSlot } from "./MatchStrip";
