// React-free barrel for Sanity migrations. The Sanity CLI's migration
// loader resolves TypeScript but doesn't know about JSX, so it can't
// touch the main `@kcvv/sanity-studio` entry (which re-exports React
// input components). Import migrations via
// `@kcvv/sanity-studio/migrations` to keep the CLI happy.

export {
  default as interviewSubjectToSubjectsMigration,
  migrateInterviewSubjectToSubjects,
} from './interview-subject-to-subjects'
export type {InterviewArticleDoc} from './interview-subject-to-subjects'

export {
  default as mergeRelatedArticlesIntoRelatedContentMigration,
  migrateMergeRelatedArticlesIntoRelatedContent,
} from './merge-related-articles-into-related-content'
export type {
  ArticleDoc as RelatedContentArticleDoc,
  RelatedRef,
} from './merge-related-articles-into-related-content'

export {
  default as backfillEventSlugMigration,
  migrateBackfillEventSlug,
  slugifyTitle,
} from './backfill-event-slug'
export type {EventDoc as BackfillEventSlugDoc} from './backfill-event-slug'

export {
  default as qaPairRespondentsMigration,
  migrateQaPairRespondents,
  defaultGenKey as defaultQaPairRespondentGenKey,
} from './qa-pair-respondents'
export type {
  ArticleWithQaDoc as QaPairRespondentsArticleDoc,
  QaBlockLike as QaPairRespondentsBlock,
  QaPairLike as QaPairRespondentsPair,
} from './qa-pair-respondents'

export {
  default as articleImageVideoBlockWidthMigration,
  migrateArticleImageVideoBlockWidth,
} from './articleimage-videoblock-width'
export type {
  ArticleWithWidthBlocksDoc as ArticleImageVideoBlockWidthDoc,
  BlockWithWidthLike as ArticleImageVideoBlockWidthBlock,
} from './articleimage-videoblock-width'

export {
  default as imageToArticleImageMigration,
  migrateImageToArticleImage,
} from './image-to-articleimage'
export type {
  ArticleWithImageBlocksDoc as ImageToArticleImageDoc,
  LegacyImageBlock as ImageToArticleImageLegacyBlock,
} from './image-to-articleimage'

export {default as pageImageToArticleImageMigration} from './page-image-to-articleimage'

export {
  default as dropPlayerUnusedFieldsMigration,
  migrateDropPlayerUnusedFields,
} from './drop-player-unused-fields'
export type {PlayerWithUnusedFieldsDoc as DropPlayerUnusedFieldsDoc} from './drop-player-unused-fields'

export {
  default as unsetPlayerPlaceholderPsdImageMigration,
  migrateUnsetPlayerPlaceholderPsdImage,
  PSD_PLACEHOLDER_ASSET_REF,
} from './unset-player-placeholder-psd-image'
export type {PlayerWithPsdImageDoc as UnsetPlayerPlaceholderPsdImageDoc} from './unset-player-placeholder-psd-image'

export {
  default as normalizeArticleTagCasingMigration,
  migrateNormalizeArticleTagCasing,
  canonicaliseTags,
  CANONICAL_TAGS,
} from './normalize-article-tag-casing'
export type {TaggedArticleDoc as NormalizeArticleTagCasingDoc} from './normalize-article-tag-casing'

export {default as dropTeamSeasonMigration, migrateDropTeamSeason} from './drop-team-season'
export type {TeamWithSeasonDoc as DropTeamSeasonDoc} from './drop-team-season'

export {
  default as dropResponsibilityTeamRoleFallbackMigration,
  migrateDropResponsibilityTeamRoleFallback,
} from './drop-responsibility-team-role-fallback'
export type {
  ResponsibilityWithTeamRoleFallbackDoc as DropResponsibilityTeamRoleFallbackDoc,
  ResponsibilityStepLike as DropResponsibilityTeamRoleFallbackStepLike,
  ResponsibilityStepContactLike as DropResponsibilityTeamRoleFallbackStepContactLike,
} from './drop-responsibility-team-role-fallback'

export {
  default as dropTeamTrainingScheduleMigration,
  migrateDropTeamTrainingSchedule,
} from './drop-team-training-schedule'
export type {TeamWithTrainingScheduleDoc as DropTeamTrainingScheduleDoc} from './drop-team-training-schedule'

export {
  default as repointLegacyPlayerLinksMigration,
  assertPlayerRowsNonEmpty,
  migrateRepointLegacyPlayerLinks,
  resolvePlayerPsdId,
  rewritePlayerLinksInBlock,
  rewritePlayerLinksInHtml,
} from './repoint-legacy-player-links'
export type {
  ArticleOrPageDoc as RepointLegacyPlayerLinksDoc,
  PlayerRow as RepointLegacyPlayerLinksPlayerRow,
  PortableTextBlockLike as RepointLegacyPlayerLinksBlock,
  PortableTextMarkDef as RepointLegacyPlayerLinksMarkDef,
  PortableTextSpan as RepointLegacyPlayerLinksSpan,
} from './repoint-legacy-player-links'

export {
  default as auditCoverImageRequiredMigration,
  auditCoverImageRequired,
} from './audit-coverimage-required'
export type {CoverImageArticleDoc as AuditCoverImageRequiredDoc} from './audit-coverimage-required'

export {default as auditFactBlocksMigration, auditFactBlocks} from './audit-fact-blocks'
export type {FactBlockArticleDoc as AuditFactBlocksDoc} from './audit-fact-blocks'

export {
  default as backfillArticleTypeMigration,
  migrateBackfillArticleType,
} from './backfill-article-type'
export type {ArticleTypeDoc as BackfillArticleTypeDoc} from './backfill-article-type'

export {
  default as enrichTeamStaffWithRoleMigration,
  migrateEnrichTeamStaffWithRole,
} from './enrich-team-staff-with-role'
export type {
  StaffEntryLike as EnrichTeamStaffWithRoleEntry,
  TeamWithStaffDoc as EnrichTeamStaffWithRoleDoc,
} from './enrich-team-staff-with-role'

export {
  default as titleToPortableTextMigration,
  migrateTitleToPortableText,
} from './title-to-portable-text'
export type {StringTitleArticleDoc as TitleToPortableTextDoc} from './title-to-portable-text'

export {
  default as titlePortableTextToStringMigration,
  migrateTitlePortableTextToString,
} from './title-portable-text-to-string'
export type {PortableTextTitleArticleDoc as TitlePortableTextToStringDoc} from './title-portable-text-to-string'

export {
  default as backfillOrganigramPillarMigration,
  migrateBackfillOrganigramPillar,
} from './backfill-organigram-pillar'
export type {OrganigramNodeDoc as BackfillOrganigramPillarDoc} from './backfill-organigram-pillar'

export {
  default as renameKantineVerhuurStepMigration,
  migrateRenameKantineVerhuurStep,
} from './rename-kantine-verhuur-step'
export type {KantineVerhuurResponsibilityDoc as RenameKantineVerhuurStepDoc} from './rename-kantine-verhuur-step'

export {default as bannerImageMigration, migrateBannerImage} from './rename-banner-image'
export {
  default as jeugdBackgroundImageMigration,
  migrateJeugdBackgroundImage,
} from './rename-jeugd-background-image'
export {default as articleBodyImageMigration, migrateArticleBodyImage} from './rename-article-body-image'
