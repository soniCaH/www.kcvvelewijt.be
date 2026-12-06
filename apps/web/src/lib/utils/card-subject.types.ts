/**
 * The four subject kinds an imageless card can stand in for (#2462). Every
 * kind but `"document"` has a subject-specific artefact; a document falls
 * through to `<NewsCard>`'s own default hatch instead — see
 * `getCardSubjectArtefact` (`components/design-system/card-subject-artefact.tsx`).
 */
export type CardArtefactSubject =
  | {
      kind: "person";
      /**
       * The #2485 amendment to #2462 rule 1 — *person* resolves one level
       * finer, keyed on the document the card was built from, never on the
       * route and never on role text. A player document takes the jersey;
       * a staff document takes the coat.
       */
      personType: "player" | "staff";
      /**
       * Stable identity, e.g. the Sanity `_id` — never a display name.
       * Fed through `playerFigureSeed` (the one owner of what a seed
       * string is), the same way `<SquadGrid>`'s `<PlayerCard>` and
       * `<PlayerHero>` already do, so a given player draws the same figure
       * everywhere `<JerseyIllustration>` renders them.
       */
      id: string;
    }
  | {
      kind: "team";
      /** Optional chest letter (e.g. age group) — forwarded to `<JerseyShirt>`. */
      ageLabel?: string | null;
    }
  | {
      kind: "club";
      /** Club / opponent name — drives `<Crest>`'s initialled-disc fallback. */
      name: string;
      /**
       * Club logo URL. Passed through to `<Crest>` unchanged — see the #2472 note on `getCardSubjectArtefact`
       * in `components/design-system/card-subject-artefact.tsx`.
       */
      logoUrl?: string | null;
    }
  | { kind: "document" };
