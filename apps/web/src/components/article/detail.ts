/**
 * A root file of `components/article`: the pieces of the article detail page
 * (`app/(main)/nieuws/[slug]/`, #3991), the only door into their feature
 * folders (docs/agents/module-borders.md). `index.ts` serves the listing, a
 * client bundle that must not pull the article body in with it.
 */
export {
  ArticleBody,
  QaTailSection,
  hasRenderableBody,
  qaBlocksToTailSection,
  type QaBlocksToTailSectionResult,
} from "./ArticleBody";
export { ArticleBodyMotion } from "./ArticleBodyMotion";
export { ArticleCredits } from "./ArticleCredits";
export { ArticleCtaBand } from "./ArticleCtaBand";
export { ArticleMetadata } from "./ArticleMetadata";
export { ArticleViewTracker } from "./ArticleViewTracker";
export { EditorialHero, type HeroMatchData } from "./EditorialHero";
export { resolveSubject } from "./SubjectAttribution";
export { MatchGoalsBlock, hasGoalEvents } from "./blocks/MatchGoalsBlock";
export { EventDetailBlock, deriveIsPast } from "./blocks/EventDetailBlock";
export type { EventFactValue } from "./blocks/EventFact";
