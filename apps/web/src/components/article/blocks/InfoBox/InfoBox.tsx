import { PortableText } from "@portabletext/react";
import type {
  PortableTextBlock,
  PortableTextComponents,
} from "@portabletext/react";
import { useId } from "react";
import type { ReactNode } from "react";
import { ShieldCheck } from "@/lib/icons.redesign";
import { PageBlockLink } from "../pageBlockLink";

export interface InfoBoxValue {
  _key?: string;
  /** The large italic display sentence. */
  headline?: string | null;
  /** Smaller text under it: bold and links. */
  body?: PortableTextBlock[] | null;
  icon?: "shield" | "none" | null;
}

const BODY_COMPONENTS: PortableTextComponents = {
  block: {
    normal: ({ children }) => <p className="text-body-md">{children}</p>,
  },
  marks: {
    link: ({
      children,
      value,
    }: {
      children?: ReactNode;
      value?: { href?: string };
    }) => (
      <PageBlockLink tone="dark" href={value?.href}>
        {children}
      </PageBlockLink>
    ),
  },
};

export interface InfoBoxProps {
  value: InfoBoxValue;
}

/**
 * <InfoBox> — the dark green highlight box of a Page body (#3911): an optional
 * icon, one large italic line and smaller text under it. A complementary
 * landmark named by its own large line, so no extra label is authored.
 *
 * Links in the text are warm yellow and underlined (`<PageBlockLink
 * tone="dark">`): on this surface the cream-surface marker is invisible.
 * Renders nothing without a headline.
 */
export const InfoBox = ({ value }: InfoBoxProps) => {
  const headlineId = useId();
  if (!value.headline) return null;
  const showIcon = (value.icon ?? "shield") === "shield";

  return (
    <aside
      data-info-box="true"
      aria-labelledby={headlineId}
      className="bg-jersey-deep-dark text-cream border-ink shadow-paper-md mt-8 mb-10 flex flex-col gap-4 border-2 p-6 sm:flex-row sm:items-start sm:p-8"
    >
      {showIcon ? (
        <ShieldCheck size={40} aria-hidden="true" className="shrink-0" />
      ) : null}
      <div className="flex flex-col gap-3">
        <p
          id={headlineId}
          className="font-display text-display-sm font-bold whitespace-pre-line italic"
        >
          {value.headline}
        </p>
        {value.body && value.body.length > 0 ? (
          <PortableText value={value.body} components={BODY_COMPONENTS} />
        ) : null}
      </div>
    </aside>
  );
};
