import { PortableText } from "@portabletext/react";
import type {
  PortableTextBlock,
  PortableTextComponents,
} from "@portabletext/react";
import {
  DownloadButton,
  EditorialHeading,
  MonoLabel,
  TapedCard,
} from "@/components/design-system";
import { cn } from "@/lib/utils/cn";
import { lightLinkMark } from "../pageBlockLink";
import { hasExtra, pageCountLabel } from "./documentLayout";
import type { ShowableDocument } from "./types";

const INTRO_COMPONENTS: PortableTextComponents = {
  block: {
    normal: ({ children }) => (
      <p className="text-body-sm text-ink mt-2">{children}</p>
    ),
  },
  marks: { link: lightLinkMark },
};

const EXTRA_COMPONENTS: PortableTextComponents = {
  block: {
    normal: ({ children }) => (
      <p className="text-body-sm text-ink mt-3">{children}</p>
    ),
    h4: ({ children }) => (
      <h4 className="font-display text-display-sm text-ink font-bold italic">
        {children}
      </h4>
    ),
  },
  list: {
    bullet: ({ children }) => (
      <ul className="text-body-sm text-ink mt-3 grid list-disc gap-x-8 gap-y-1.5 pl-5 md:grid-cols-2">
        {children}
      </ul>
    ),
  },
  listItem: { bullet: ({ children }) => <li>{children}</li> },
  marks: { link: lightLinkMark },
};

export interface DocumentCardProps {
  doc: ShowableDocument;
  /** Spans both columns of the group's desktop grid (see `fullWidthFlags`). */
  fullWidth: boolean;
}

/**
 * <DocumentCard> — one policy document on a Page: "voor wie" label, title,
 * intro, optional extra content and a footer with the PDF's page count and its
 * Download button (`<DownloadButton variant="compact">`, so the file opens in a
 * new tab like every other download). Rendered as an `<li>` of
 * `<DocumentGroup>`'s list.
 *
 * The caller leaves out cards that cannot render (`isShowable`).
 */
export const DocumentCard = ({ doc, fullWidth }: DocumentCardProps) => {
  const pages = doc.pageCount ? pageCountLabel(doc.pageCount) : null;
  const label = `${doc.title} (${["PDF", pages].filter(Boolean).join(", ")})`;

  return (
    <TapedCard
      as="li"
      rotation="none"
      shadow="md"
      padding="md"
      className={cn("flex flex-col", fullWidth && "md:col-span-2")}
      dataAttrs={{ "data-span": fullWidth ? "full" : "half" }}
    >
      {doc.audience ? (
        <MonoLabel variant="pill-jersey-deep" size="sm">
          {doc.audience}
        </MonoLabel>
      ) : null}
      <EditorialHeading level={3} size="display-sm" className="mt-3">
        {doc.title}
      </EditorialHeading>
      {doc.intro && doc.intro.length > 0 ? (
        <PortableText
          value={doc.intro as PortableTextBlock[]}
          components={INTRO_COMPONENTS}
        />
      ) : null}
      {hasExtra(doc) ? (
        <div className="border-ink [&_ul+p]:text-ink-muted mt-6 border-t-2 pt-5 [&_ul+p]:mt-4">
          <PortableText
            value={doc.extra as PortableTextBlock[]}
            components={EXTRA_COMPONENTS}
          />
        </div>
      ) : null}
      <div className="border-ink/20 mt-auto flex items-center justify-between gap-4 border-t pt-4">
        <MonoLabel tone="muted">
          {["PDF", pages?.toUpperCase()].filter(Boolean).join(" · ")}
        </MonoLabel>
        <DownloadButton
          variant="compact"
          href={doc.fileUrl}
          label={label}
          mimeType={doc.fileMimeType ?? undefined}
          fileName={doc.fileOriginalFilename ?? undefined}
        />
      </div>
    </TapedCard>
  );
};
