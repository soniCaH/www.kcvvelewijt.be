import type React from "react";
import { createContext, useContext } from "react";
import { TOKENS } from "@/lib/og/share-tokens";
import { DISPLAY_FONT, MONO_FONT } from "../constants";
import { toSameOriginImage } from "./theme";
import { formatSponsorAlt } from "@/components/sponsors/formatSponsorAlt";
import type { MatchbalSponsorVM } from "@/lib/repositories/sponsor.repository";

/**
 * The Matchbal sponsor of the picked match (#3925, decided in #3657). `/share`
 * provides it for a match story only; news and event stories never get one.
 */
export type ShareSponsor = Pick<MatchbalSponsorVM, "id" | "name" | "logoUrl">;

export const ShareSponsorContext = createContext<ShareSponsor | null>(null);

export const useShareSponsor = () => useContext(ShareSponsorContext);

/** Set by `ShareFrame`: look W's footer is shared by story and square. */
export const ShareSquareContext = createContext(false);

/**
 * The Matchbal plate in a look's own footer: white, a thin ink border, so a
 * coloured logo reads on any ground. A story plate says "Matchbal" before the
 * logo; a square one shows the logo only. Without a Matchbal it draws
 * `fallback`, so the card is exactly as it was.
 */
export const SponsorPlate = ({
  size,
  square,
  fallback = null,
}: {
  /** Logo height in canvas px. */
  size: number;
  square: boolean;
  fallback?: React.ReactNode;
}) => {
  const sponsor = useShareSponsor();
  if (!sponsor) return <>{fallback}</>;
  return (
    <span
      data-testid="share-sponsor"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: size * 0.35,
        background: "#ffffff",
        padding: `${size * 0.18}px ${size * 0.3}px`,
        border: `3px solid ${TOKENS.ink}`,
        flexShrink: 0,
      }}
    >
      {!square && (
        <span
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: size * 0.28,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: TOKENS.inkMuted,
            whiteSpace: "nowrap",
          }}
        >
          Matchbal
        </span>
      )}
      {sponsor.logoUrl ? (
        <img
          // Same-origin route + sanitizer at the sink, like the crests: the
          // PNG capture can only read a same-origin image.
          src={toSameOriginImage(sponsor.logoUrl, 384)}
          alt={formatSponsorAlt(sponsor.name)}
          crossOrigin="anonymous"
          // Sanity logos are 2:1 canvases with white space around the mark.
          style={{ height: size, maxWidth: size * 5, objectFit: "contain" }}
        />
      ) : (
        <span
          style={{
            fontFamily: DISPLAY_FONT,
            fontStyle: "italic",
            fontSize: size * 0.45,
            lineHeight: 1,
            color: TOKENS.ink,
            // A long name wraps inside the logo's width limit, so the plate
            // never grows past the footer it sits in.
            maxWidth: size * 5,
            overflowWrap: "anywhere",
            textWrap: "balance",
          }}
        >
          {sponsor.name}
        </span>
      )}
    </span>
  );
};

/** Look W: the plate sits beside the wordmark, which stays. */
export const WithSponsorPlate = ({
  size,
  alignSelf,
  children,
}: {
  size: number;
  /** The wordmark's own `alignSelf`, moved to the row it shares with the plate. */
  alignSelf?: React.CSSProperties["alignSelf"];
  children: React.ReactNode;
}) => {
  const sponsor = useShareSponsor();
  const square = useContext(ShareSquareContext);
  if (!sponsor) return <>{children}</>;
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 32, alignSelf }}>
      <SponsorPlate size={square ? size * 0.8 : size} square={square} />
      {children}
    </span>
  );
};
