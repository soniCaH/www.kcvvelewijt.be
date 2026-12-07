/**
 * Analytics taxonomy — single source of truth (issue #1974).
 *
 * Both `create-ga4-dimensions.mjs` (GA4 custom dimensions) and `sync-gtm.mjs`
 * (GTM trigger regex + Data Layer Variables + GA4 Event-tag param rows) import
 * from here, so the two can never drift.
 *
 * GROUND TRUTH = code. Every entry below is enumerated from the `trackEvent`
 * calls, `use*Analytics` hooks, and `<PageViewTracker>` / `<TrackInView>` /
 * `<EditorialHubAnalytics>` `eventName=` literals in `apps/web/src`. When the
 * code changes an event/param, update this file — not the scripts.
 *
 * `parameterName` is the **dataLayer key** the code actually pushes, so a
 * GTM Data Layer Variable reading that key maps 1:1 into the GA4 param of the
 * same name. Pre-existing GTM DLVs whose key is NOT listed here
 * (e.g. legacy `match_status`, `target_id`, `source_entity_type`; none of them
 * is a GA4 dimension) surface in
 * `sync-gtm.mjs`'s read-only orphan report — they are never auto-deleted.
 *
 * GA4 caps event-scoped custom dimensions at 50. It held 48 of 50 on 2026-12-04;
 * the live free count is in GA4 Admin → Custom definitions → Quota information.
 */

/**
 * Event-name prefixes, in canonical order. The live GTM "Custom Event — KCVV
 * Analytics" trigger's Event-name RegEx must equal `buildTriggerRegex()`
 * byte-for-byte. Each token is the leading segment of one event family fired
 * by the app; `article_` also covers `article_video_*` (substring match).
 *
 * Dropped vs the old canonical (verified zero code matches 2026-06-21):
 *   homepage_, directions_, firstteam_strip_, article_video_ (redundant).
 */
export const prefixes = [
  "responsibility_",
  "search_",
  "organigram_",
  "related_content_",
  "related_article_",
  "article_",
  "event_",
  "player_",
  "match_",
  "team_",
  "clubshop_banner_",
  "kalender_",
  "sponsor_",
  "banner_",
  "nav_",
  "footer_",
  "jeugd_",
  "hub_",
  "board_",
  "geschiedenis_",
  "ultras_",
  "membership_",
  "error_",
  "gallery_",
  // `<EmptyState>`'s mandatory undo (#2691). `empty_state_undo` only —
  // reuses the already-registered `source` dimension ("Interaction source")
  // for which of the five surfaces rendered the undo, and the already-
  // registered `filter_type` dimension for the facet that was active. No
  // new custom dimensions (review round 1: an earlier version minted a new
  // `surface` dimension, which would have taken this list past GA4's 50
  // event-scoped-dimension cap).
  "empty_state_",
  // `/inhoud`, the contents page (#2622). `inhoud_view` +
  // `inhoud_entry_click`; the click reuses the already-registered `category`
  // (which of the four groups) and `position` (rank inside it) dimensions, so
  // this prefix is the whole taxonomy change — no new custom definitions.
  "inhoud_",
  // Homepage identity band (#3417). `identity_band_click` only; reuses the
  // already-registered `cta` dimension (`word_lid` / `onze_club`) — no new
  // custom definitions.
  "identity_band_",
  // `/share`, the story tool (#3539, spec #3535). `share_image_saved` only;
  // reuses the registered `article_type` / `event_type` dimensions, the
  // other params stay unregistered (DebugView only) — no new custom
  // definitions.
  "share_",
  // EK Darts signup on `/darts` (#3812). `darts_signup_start`,
  // `darts_signup_submit` (`waitlist`, `has_remark`), `darts_signup_error`
  // (`fields`, `source`). Only `waitlist` is new, and it is unregistered
  // (DebugView only).
  "darts_",
];

/** The canonical GTM Custom-Event trigger RegEx (prefixes joined with `|`). */
export function buildTriggerRegex() {
  return prefixes.join("|");
}

/**
 * Names `docs/analytics-ga4-setup.md` uses that are in neither `params` nor the app's code, on purpose:
 * what GA4 measures by itself (Enhanced Measurement), and the legacy GTM Data Layer Variables the guide
 * says are not GA4 dimensions. `scripts/check-doc-rules.test.mjs` lets the guide name them (R158).
 */
export const ga4OwnNames = [
  "page_location",
  "session_id",
  "page_view",
  "file_download",
  "file_name",
  "file_extension",
  "link_url",
  "search_term",
];
export const legacyDataLayerVariables = [
  "target_id",
  "match_status",
  "source_entity_type",
];

/**
 * GA4 custom-dimension parameters (EVENT scope). `parameterName` is the
 * dataLayer key; `displayName` is the GA4 UI label. Grouped by event family
 * for review; order does not matter to either script.
 */
export const params = [
  // ── Search / organigram / responsibility (hub) ──────────────────────────
  { parameterName: "role", displayName: "Role" },
  { parameterName: "query_text", displayName: "Query text" },
  { parameterName: "query_length", displayName: "Query length" },
  // `search_failed` carries it (`useSearchAnalytics`): collected, not registered, the raw event count is the alarm.
  {
    parameterName: "answer_shown",
    displayName: "Answer shown",
    registered: false,
  },
  { parameterName: "results_count", displayName: "Results count" },
  { parameterName: "had_results", displayName: "Had results" },
  { parameterName: "filter_type", displayName: "Filter type" },
  { parameterName: "result_type", displayName: "Result type" },
  { parameterName: "result_title", displayName: "Result title" },
  { parameterName: "path_id", displayName: "Path ID" },
  { parameterName: "category", displayName: "Category" },
  { parameterName: "position", displayName: "Position" },
  { parameterName: "contact_type", displayName: "Contact type" },
  { parameterName: "dwell_seconds", displayName: "Dwell seconds" },
  { parameterName: "step_index", displayName: "Step index", registered: false },
  { parameterName: "node_id", displayName: "Node ID hashed" },
  { parameterName: "view", displayName: "View" },
  { parameterName: "source", displayName: "Interaction source" },
  { parameterName: "department", displayName: "Department" },
  { parameterName: "member_id", displayName: "Member ID hashed" },
  // ── Related content ─────────────────────────────────────────────────────
  { parameterName: "target_type", displayName: "Target type" },
  {
    parameterName: "target_slug",
    displayName: "Target slug",
    registered: false,
  },
  {
    parameterName: "content_types",
    displayName: "Content types",
    registered: false,
  },
  { parameterName: "count", displayName: "Content count", registered: false },
  { parameterName: "page_type", displayName: "Page type", registered: false },
  { parameterName: "page_slug", displayName: "Page slug", registered: false },
  // ── Articles ────────────────────────────────────────────────────────────
  { parameterName: "article_type", displayName: "Article type" },
  { parameterName: "article_id_hashed", displayName: "Article ID hashed" },
  { parameterName: "article_slug", displayName: "Article slug" },
  { parameterName: "has_subject", displayName: "Has subject" },
  { parameterName: "subject_kind", displayName: "Subject kind" },
  {
    parameterName: "subject_count",
    displayName: "Subject count",
    registered: false,
  },
  { parameterName: "channel", displayName: "Share channel" },
  {
    parameterName: "related_article_id_hashed",
    displayName: "Related article ID hashed",
  },
  // ── Article video ───────────────────────────────────────────────────────
  { parameterName: "video_source", displayName: "Video source" },
  { parameterName: "video_provider", displayName: "Video provider" },
  { parameterName: "video_position", displayName: "Video position" },
  // ── Events (article surface + detail) ───────────────────────────────────
  { parameterName: "event_type", displayName: "Event type" },
  { parameterName: "event_slug", displayName: "Event slug" },
  { parameterName: "event_date", displayName: "Event date" },
  { parameterName: "has_ticket_url", displayName: "Has ticket URL" },
  { parameterName: "cta", displayName: "CTA" },
  // ── Player / match / team ───────────────────────────────────────────────
  {
    parameterName: "player_slug",
    displayName: "Player slug",
    registered: false,
  },
  { parameterName: "match_id", displayName: "Match ID" },
  { parameterName: "status", displayName: "Match status", registered: false },
  { parameterName: "team_slug", displayName: "Team slug" },
  // ── Clubshop banner ─────────────────────────────────────────────────────
  { parameterName: "destination", displayName: "Destination" },
  // ── Kalender ────────────────────────────────────────────────────────────
  { parameterName: "kalender_type", displayName: "Kalender type" },
  {
    parameterName: "teams_count",
    displayName: "Teams count",
    registered: false,
  },
  { parameterName: "side", displayName: "Match side", registered: false },
  // `kalender_subscribe_webcal` (#3643) adds no param: it reuses `teams_count`,
  // `side` (unregistered) and `source` (registered above). It also pushes
  // `events`, which this list does not carry, so GTM does not forward it (not
  // even to DebugView).
  // `kalender_subscribe_copy`'s `events` param (#2705, club-activities
  // switch) mints no dimension of its own: it is not in this list and rides
  // `event_name` instead (see the #2419/#2400 note below). Registering one is a
  // later human call (#3962). Do not re-add it.
  // ── Sponsors ────────────────────────────────────────────────────────────
  { parameterName: "sponsor_id", displayName: "Sponsor ID hashed" },
  { parameterName: "tier", displayName: "Sponsor tier" },
  // ── Global chrome + homepage banners (#2419 / #2400) ────────────────────
  // No new params: `nav_link_click` / `footer_link_click` reuse `destination`
  // + `source` + `category` (the footer column), and `banner_impression` /
  // `banner_click` reuse `position` (the a/b/c slot) + `destination`. These families
  // deliberately mint no dimension of their own — `event_name` segments them.
  // Registering one is a later human call (#3962).
  // Note `position` is a 1-indexed rank everywhere else (search results, hub
  // rows); the banner families overload it with the a/b/c slot letter, which
  // matches the Sanity field names (`bannerSlotA`) an editor would change.
  // Any report on `position` therefore has to filter by `event_name` first.
  // `nav_parent_click` (#2570, the up-link to a route's structural parent)
  // is the same shape: no new params, `page_slug` (the source route) +
  // `destination` (the parent href), both listed above
  // (`page_slug` is unregistered); it mints no dimension either.
  // ── Jeugd nav hub ───────────────────────────────────────────────────────
  { parameterName: "card_type", displayName: "Card type" },
  { parameterName: "tag", displayName: "Card tag" },
  // ── Board ───────────────────────────────────────────────────────────────
  { parameterName: "board", displayName: "Board", registered: false },
  // ── Error pages ─────────────────────────────────────────────────────────
  { parameterName: "error_code", displayName: "Error code" },
  { parameterName: "path", displayName: "Path", registered: false },
  { parameterName: "action", displayName: "Error action" },
  // ── Gallery ─────────────────────────────────────────────────────────────
  { parameterName: "gallery_slug", displayName: "Gallery slug" },
  {
    parameterName: "image_count",
    displayName: "Image count",
    registered: false,
  },
  {
    parameterName: "image_index",
    displayName: "Image index",
    registered: false,
  },
  // ── Membership form (conversion — added #1974) ──────────────────────────
  { parameterName: "is_minor", displayName: "Is minor" },
  { parameterName: "has_prior_club", displayName: "Has prior club" },
  // #3433 — collected on the event (GTM forwards it); `registered: false`
  // keeps `create-ga4-dimensions.mjs` from minting a dimension.
  { parameterName: "has_remark", displayName: "Has remark", registered: false },
  // #3636 — `membership_form_start`, also carries `role` (above). Forwarded
  // unregistered (DebugView only).
  {
    parameterName: "restored_draft",
    displayName: "Restored draft",
    registered: false,
  },
  // #3637 — `membership_form_error`: comma-joined field names, never values,
  // cut to GA4's 100-character limit and ending in `,+N` when names were left
  // out (#3914); also carries `role` and `source` (both registered above).
  // Unregistered (DebugView only).
  { parameterName: "fields", displayName: "Error fields", registered: false },
  // ── /hulp team card (#3558, #3559) ─────────────────────────────────────
  // `organigram_team_card_shown`, `organigram_team_not_found`,
  // `organigram_team_guess_answered`. Forwarded unregistered (DebugView
  // only).
  {
    parameterName: "match_kind",
    displayName: "Team match kind",
    registered: false,
  },
  { parameterName: "team_ages", displayName: "Team ages", registered: false },
  { parameterName: "query_kind", displayName: "Query kind", registered: false },
  { parameterName: "answer", displayName: "Guess answer", registered: false },
  {
    parameterName: "team_age",
    displayName: "Guessed team age",
    registered: false,
  },
  // ── Share tool (#3539) ──────────────────────────────────────────────────
  // `share_image_saved`. Reuses `article_type` / `event_type` and, for the
  // Matchbal plate (#3925), `sponsor_id` above (registered dimensions); the
  // other nine are forwarded by the GA4 tag as unregistered params (one DLV +
  // one tag row each, `registered: false`): visible in DebugView, no custom
  // dimension.
  {
    parameterName: "content_type",
    displayName: "Share content type",
    registered: false,
  },
  {
    parameterName: "template",
    displayName: "Share template",
    registered: false,
  },
  { parameterName: "look", displayName: "Share look", registered: false },
  { parameterName: "theme", displayName: "Share theme", registered: false },
  { parameterName: "wash", displayName: "Share wash", registered: false },
  { parameterName: "format", displayName: "Share format", registered: false },
  {
    parameterName: "cover_mode",
    displayName: "Share cover mode",
    registered: false,
  },
  {
    parameterName: "blocks_moved",
    displayName: "Share blocks moved",
    registered: false,
  },
  {
    parameterName: "fallback_used",
    displayName: "Share fallback used",
    registered: false,
  },
  // ── EK Darts signup (#3812) ─────────────────────────────────────────────
  // `darts_signup_submit`: whether the team landed on the wachtlijst. Forwarded
  // unregistered (DebugView only).
  { parameterName: "waitlist", displayName: "On waitlist", registered: false },
];
