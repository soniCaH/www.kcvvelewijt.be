import Link from "next/link";
import type { ReactNode } from "react";
import { ExternalMark } from "@/components/design-system/ExternalMark";
import { LinkPendingDots } from "@/components/design-system";
import { cn } from "@/lib/utils/cn";
import { isSafeHref } from "@/lib/utils/is-safe-href";

/**
 * The `link` mark for the Page blocks that carry their own text (`documentCard`
 * intro and extra, `infoBox` body, #3911). A root-relative href is a route
 * (`<Link>`); `http(s):` opens a new tab; `mailto:`/`tel:` stay plain anchors.
 *
 * `light` is the cream-surface marker (`.prose-link`). `dark` is for the
 * `jersey-deep-dark` box: there the marker is invisible, because the link used
 * to take the text's own colour, so a dark link is warm yellow and underlined
 * (the underline carries it for readers who cannot tell the colours apart).
 * An external link opens a new tab in both tones, so it always carries the
 * glyph and the screen-reader announcement (`<ExternalMark>`).
 */
const PageBlockLink = ({
  tone,
  href,
  children,
}: {
  tone: "light" | "dark";
  href?: string;
  children?: ReactNode;
}) => {
  // No href, or one that is not a route, an anchor or a safe absolute URL
  // (`javascript:`, `data:`): keep the words, drop the link, rather than a link
  // to `#` or a script.
  const target = href?.trim() ?? "";
  // A route starts with one "/" and has no whitespace or control character:
  // `//host` and `/\host` are protocol-relative (browsers also strip a tab, so
  // "/<TAB>/host" becomes `//host`), which would leave the site.
  const isRoute =
    (/^\/(?![/\\])/.test(target) && !/[\s\u0000-\u001f\u007f]/.test(target)) ||
    target.startsWith("#");
  if (!target || !(isRoute || isSafeHref(target))) return <>{children}</>;
  const isExternal = /^https?:/i.test(target);
  const className =
    tone === "light"
      ? "prose-link"
      : cn(
          "text-warm font-semibold underline underline-offset-4",
          "hover-underline-thicken",
        );

  if (target.startsWith("/")) {
    return (
      <Link href={target} className={className}>
        {children}
        {/* The dark box is `jersey-deep-dark`: the default dots all but vanish there. */}
        <LinkPendingDots tone={tone === "dark" ? "light" : "default"} />
      </Link>
    );
  }
  return (
    <a
      href={target}
      className={className}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noopener noreferrer" : undefined}
    >
      {children}
      {isExternal ? <ExternalMark /> : null}
    </a>
  );
};

const linkMarkFor = (tone: "light" | "dark") => {
  const LinkMark = ({
    children,
    value,
  }: {
    children?: ReactNode;
    value?: { href?: string };
  }) => (
    <PageBlockLink tone={tone} href={value?.href}>
      {children}
    </PageBlockLink>
  );
  return LinkMark;
};

/** Portable Text `marks.link` renderers of the Page block texts: cream surface and dark box. */
export const lightLinkMark = linkMarkFor("light");
export const darkLinkMark = linkMarkFor("dark");
