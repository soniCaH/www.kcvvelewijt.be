import type { ReactNode } from "react";
import { TOP_HEADING_LEVEL } from "@/components/article/heading-level";
import {
  SubjectAvatar,
  SubjectAvatarCluster,
  type SubjectAvatarClusterMember,
} from "@/components/design-system/SubjectAvatar";
import { cn } from "@/lib/utils/cn";

/**
 * <QARow> — net-new Phase 5 interview primitive (5.d-int Round 1 lock).
 *
 * Single Q&A row in the interview body, modelled as one question with
 * one or more respondents. The visual always reads question-first,
 * respondent-block(s) below — both single and multi respondent cases
 * share the same vertical rhythm:
 *
 *   ```text
 *   Wat was het moment dat alles draaide?    ← question (italic display-sm)
 *
 *   [●L] LARS · AANVALLER                    ← respondent 1 header
 *        Halfweg de eerste helft …          ← respondent 1 answer (pl-13)
 *
 *   [●N] NIELS · MIDDENVELDER                ← respondent 2 header (only if N>1)
 *        Voor mij was het de stage.          ← respondent 2 answer
 *   ```
 *
 * The 2-col speaker-block layout (monogram avatar + answer indent)
 * stays per the 5.d2 D lock — no left-column ordinal marker.
 *
 * The unified array API lets the consumer (typically the qaBlock PT
 * serializer or `<QASection>`) wire either shape without branching.
 * Sanity schema migration to support multi-respondent qaBlocks (e.g.
 * `respondents[]` array) is a PRD §11 follow-up — the renderer ships
 * ahead of the schema, same pattern as the accent decorator + pullQuote
 * serializer.
 */
export interface QARowRespondent {
  /**
   * First name — drives the monogram avatar (one letter, uppercased: the
   * first token only, so a compound first name stays one) per the 5.d2 lock,
   * set by the round avatar family's `initials()` (#3304). For custom subjects pass `customName`; for
   * player/staff subjects pass `firstName`. Omit (`undefined`) to render
   * the row without a speaker header — used for `standard` pairs in
   * multi-subject articles whose editors didn't tag `respondentKey`
   * (legacy/optional-attribution path).
   */
  firstName?: string;
  /**
   * Full display name rendered as the visible speaker tag. Falls back to
   * `firstName`. This is visible text — it is NOT an accessible name for the
   * avatar, which is silent (#2559 rule 4) and takes no name prop.
   */
  fullName?: string;
  /**
   * Speaker role/jersey/function suffix shown in the mono caps tag
   * after the name (e.g. "AANVALLER", "TRAINER", "#9"). When omitted,
   * the tag renders just the name.
   */
  role?: string;
  /**
   * body-md answer. ReactNode so the caller can supply pre-rendered
   * Portable Text with marks, links, and the `accent` decorator.
   */
  answer: ReactNode;
  /**
   * Stable React key. Use the qaBlock `_key`/respondent `_key` from
   * Sanity, or any unique value for non-PT call-sites.
   */
  respondentKey?: string;
  /**
   * Two or more subjects who share this answer ("unaniem", #2276). When
   * set with length ≥ 2, the speaker header renders an overlapping monogram
   * cluster instead of a single avatar; `fullName` still carries the joined
   * tag text ("Julien & Niels") and `role` the "Unaniem" suffix.
   */
  cluster?: SubjectAvatarClusterMember[];
}

export interface QARowProps {
  /**
   * Italic display-sm 600 question text. Plain string — interviewer
   * questions rarely carry inline emphasis; expand the API to PT if
   * editorial need surfaces.
   */
  question: string;
  /**
   * One or more respondents. `length === 1` renders the canonical
   * single-speaker row; `length > 1` lifts the question to full width
   * and stacks per-respondent answer blocks below.
   */
  respondents: QARowRespondent[];
  className?: string;
}

interface SpeakerHeaderProps {
  firstName: string;
  fullName?: string;
  role?: string;
  cluster?: SubjectAvatarClusterMember[];
}

const SpeakerHeader = ({
  firstName,
  fullName,
  role,
  cluster,
}: SpeakerHeaderProps) => {
  const tagName = (fullName ?? firstName).trim();
  const isCluster = cluster != null && cluster.length > 1;
  return (
    <header className="flex items-center gap-3">
      {isCluster ? (
        <SubjectAvatarCluster members={cluster} scale="row" />
      ) : (
        <SubjectAvatar firstName={firstName} scale="row" />
      )}
      <p
        data-qa-row="speaker-tag"
        // `m-0` overrides the global `p { margin-bottom: 1rem }` rule in
        // globals.css so the `<p>`'s outer box equals its 40px content
        // box. Without this the parent flex `items-center` centres a
        // 56px box, pushing the text to the top of the visible area.
        className="text-ink-muted text-label m-0 flex h-10 items-center font-mono uppercase"
      >
        <span className="text-ink">{tagName}</span>
        {role ? (
          <>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span>{role}</span>
          </>
        ) : null}
      </p>
    </header>
  );
};

export const QARow = ({ question, respondents, className }: QARowProps) => {
  const isMulti = respondents.length > 1;
  if (respondents.length === 0) return null;

  if (!isMulti) {
    const r = respondents[0]!;
    const hasSpeaker =
      typeof r.firstName === "string" && r.firstName.trim().length > 0;
    return (
      <article
        data-qa-row="true"
        data-qa-row-mode="single"
        data-qa-row-has-speaker={hasSpeaker ? "true" : "false"}
        className={cn("flex flex-col", className)}
      >
        {/*
          Question always reads first, full-width — identical rhythm to the
          multi-respondent row below, so single- and multi-speaker pairs
          don't flip order mid-interview when some answers are attributed.
        */}
        {/* `TOP_HEADING_LEVEL` (`<h2>`), not a hardcoded `<h3>` (#3188 —
            axe `heading-order`): this row can land anywhere in an
            article's flow, so it takes the SAME shallowest real level
            `<ArticleBody>`'s own first subheading renders at — sharing
            the one exported constant means the two can never drift apart
            if that level ever changes. Same classes, same visual weight. */}
        <TOP_HEADING_LEVEL
          data-qa-row="question"
          className="font-display text-display-sm font-semibold italic"
        >
          {question}
        </TOP_HEADING_LEVEL>
        <div className={cn(hasSpeaker ? "mt-5" : "mt-2")}>
          {hasSpeaker && (
            <SpeakerHeader
              firstName={r.firstName!}
              fullName={r.fullName}
              role={r.role}
              cluster={r.cluster}
            />
          )}
          {/*
            Answer indent: 40px avatar + 12px header gap = `pl-13`, so the
            answer sits flush under the speaker name. Dropped when there's
            no speaker header — the row reads as a plain Q&A in that case.
          */}
          <div
            data-qa-row="answer"
            className={cn(
              "text-body-md sm:text-body-lg",
              hasSpeaker ? "mt-2 pl-13" : "",
            )}
          >
            {r.answer}
          </div>
        </div>
      </article>
    );
  }

  // Multi-respondent — lift the question above the respondents (full
  // width) so it reads as a single prompt addressed to everyone, then
  // stack each respondent's avatar + tag + answer below. Each
  // respondent's speaker header is conditional on `firstName` so a
  // duo pair with one untagged respondent renders the speaker for the
  // resolvable side and falls back to a plain answer block for the
  // other (still better than dropping the answer entirely).
  return (
    <article
      data-qa-row="true"
      data-qa-row-mode="multi"
      data-qa-row-respondent-count={respondents.length}
      className={cn("flex flex-col", className)}
    >
      {/* See the single-respondent branch above for why this is
          `TOP_HEADING_LEVEL` (#3188). */}
      <TOP_HEADING_LEVEL
        data-qa-row="question"
        className="font-display text-display-sm font-semibold italic"
      >
        {question}
      </TOP_HEADING_LEVEL>
      <div className="mt-5 flex flex-col gap-6">
        {respondents.map((r, i) => {
          const hasSpeaker =
            typeof r.firstName === "string" && r.firstName.trim().length > 0;
          return (
            <div
              key={r.respondentKey ?? `${r.firstName ?? "anon"}-${i}`}
              data-qa-row="respondent"
              data-qa-row-respondent-index={i}
              data-qa-row-has-speaker={hasSpeaker ? "true" : "false"}
            >
              {hasSpeaker && (
                <SpeakerHeader
                  firstName={r.firstName!}
                  fullName={r.fullName}
                  role={r.role}
                  cluster={r.cluster}
                />
              )}
              <div
                data-qa-row="answer"
                className={cn(
                  "text-body-md sm:text-body-lg",
                  hasSpeaker ? "mt-2 pl-13" : "",
                )}
              >
                {r.answer}
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
};
