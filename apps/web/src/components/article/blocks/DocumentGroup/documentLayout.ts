import type { DocumentCardValue } from "./types";

/** `1 blad` / `N bladen`: the page count as a Dutch phrase. */
export const pageCountLabel = (pages: number): string => {
  return pages === 1 ? "1 blad" : `${pages} bladen`;
};

/** A card with extra content takes the group's full width. */
export const hasExtra = (doc: DocumentCardValue): boolean => {
  return Array.isArray(doc.extra) && doc.extra.length > 0;
};

interface Row {
  indices: number[];
  closed: boolean;
}

/**
 * Which cards span both columns of the two-column desktop grid: those that ask
 * for it (`wantsFull`, a card with extra content) and every card that would
 * otherwise stand alone in its row, so a group never shows an empty half row.
 *
 * Cards fill the rows in order. A full-width card always starts a new row, so
 * the card before it is alone in its row too (Trots op 55 above the integriteit
 * card); the last card of an odd group is alone as well.
 */
export const fullWidthFlags = (wantsFull: boolean[]): boolean[] => {
  const rows = wantsFull.reduce<Row[]>((acc, wants, i) => {
    const last = acc.at(-1);
    if (!wants && last && !last.closed) {
      return [
        ...acc.slice(0, -1),
        { indices: [...last.indices, i], closed: true },
      ];
    }
    return [...acc, { indices: [i], closed: wants }];
  }, []);
  const alone = new Set(
    rows.filter((row) => row.indices.length === 1).flatMap((r) => r.indices),
  );
  return wantsFull.map((wants, i) => wants || alone.has(i));
};
