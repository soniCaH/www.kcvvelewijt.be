import { useId } from "react";
import { SectionHeader } from "@/components/design-system";
import { DocumentCard } from "./DocumentCard";
import { fullWidthFlags, hasExtra } from "./documentLayout";
import { isShowable, type DocumentGroupValue } from "./types";

/** Does the group render anything? It needs a title and at least one showable card. */
export const hasShowableDocuments = (value: DocumentGroupValue): boolean => {
  return Boolean(value.title) && (value.documents ?? []).some(isShowable);
};

export interface DocumentGroupProps {
  value: DocumentGroupValue;
}

/**
 * <DocumentGroup> — a titled group of `<DocumentCard>`s inside a Page body
 * (#3911). It breaks out of `<ArticleBody>`'s prose column to the page
 * container's width (same escape as a `wide` article image), with the
 * container's own `md:px-8` gutter so the cards line up with every other
 * `<PageContainer>` page.
 *
 * Two columns from `md`, one on the phone. A card that would stand alone in
 * its row, or that carries extra content, spans both columns (`fullWidthFlags`).
 * Cards that cannot render (no file) are left out before the rows are worked
 * out, so they never leave a hole. Nothing renders without a title or cards.
 */
export const DocumentGroup = ({ value }: DocumentGroupProps) => {
  const headingId = useId();
  if (!value.title || !hasShowableDocuments(value)) return null;
  const docs = (value.documents ?? []).filter(isShowable);
  const fullWidth = fullWidthFlags(docs.map(hasExtra));

  return (
    <section
      data-document-group="true"
      aria-labelledby={headingId}
      className="mt-14 w-full md:mx-[calc(50%-min(50vw,calc(var(--container-wide)/2)))] md:w-auto md:max-w-[var(--container-wide)] md:px-8"
    >
      <SectionHeader id={headingId} title={value.title} />
      <ul className="mt-8 grid gap-6 md:grid-cols-2">
        {docs.map((doc, i) => (
          <DocumentCard
            key={doc._key ?? `${i}-${doc.title}`}
            doc={doc}
            fullWidth={fullWidth[i] ?? false}
          />
        ))}
      </ul>
    </section>
  );
};
