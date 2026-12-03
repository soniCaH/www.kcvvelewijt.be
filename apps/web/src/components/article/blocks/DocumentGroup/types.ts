import type { PortableTextBlock } from "@portabletext/react";

/**
 * A `documentCard` as the Page query projects it: the Sanity file asset is
 * flattened to `fileUrl` / `fileSize` / `fileMimeType` / `fileOriginalFilename`
 * (see `PAGE_BY_SLUG_QUERY`).
 */
export interface DocumentCardValue {
  _key?: string;
  title?: string | null;
  /** "Voor wie": the short green label above the title. */
  audience?: string | null;
  intro?: PortableTextBlock[] | null;
  pageCount?: number | null;
  /** Optional extra content; a card that has it spans the group's full width. */
  extra?: PortableTextBlock[] | null;
  fileUrl?: string | null;
  fileSize?: number | null;
  fileMimeType?: string | null;
  fileOriginalFilename?: string | null;
}

export interface DocumentGroupValue {
  _key?: string;
  title?: string | null;
  documents?: DocumentCardValue[] | null;
}

/** A card that can render: it has a title and a file to open. */
export type ShowableDocument = DocumentCardValue & {
  title: string;
  fileUrl: string;
};

/** The one place that decides a card is worth rendering (a card whose file asset is gone would promise a download it cannot give). */
export const isShowable = (doc: DocumentCardValue): doc is ShowableDocument => {
  return Boolean(doc.title && doc.fileUrl);
};
