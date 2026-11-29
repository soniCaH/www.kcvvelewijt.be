// PROTOTYPE (#3657) — throwaway. Sponsor slot variants on every /share look.
// Lives on branch prototype/issue-3657 only; never merge.

import type React from "react";
import { createContext, useContext } from "react";
import { MONO_FONT, TOKENS } from "../constants";

export type SponsorVariant = "geen" | "strook" | "voet" | "drie";
export type ProtoSponsor = { name: string; logoUrl: string };

export const SPONSOR_VARIANTS: { id: SponsorVariant; name: string }[] = [
  { id: "geen", name: "Zonder sponsor (nu)" },
  { id: "strook", name: "A · Eigen strook, 1 logo" },
  { id: "voet", name: "B · In de voet van de look" },
  { id: "drie", name: "C · Eigen strook, 3 logo's" },
];

export type TicketLayout = "huidig" | "rij" | "stapel";

export const PrototypeSponsorContext = createContext<{
  variant: SponsorVariant;
  sponsors: ProtoSponsor[];
  ticket: TicketLayout;
} | null>(null);

/** Set by the W frame so its footer plate can shrink on a square. */
export const ProtoSquareContext = createContext(false);

const useProto = () => useContext(PrototypeSponsorContext);

/** Ticket body layout under test; "huidig" outside the prototype. */
export const useTicketLayout = (): TicketLayout =>
  useProto()?.ticket ?? "huidig";

/** True when variant B draws a logo in the look's footer. */
export const useFootSponsor = (): boolean => {
  const p = useProto();
  return p?.variant === "voet" && p.sponsors.length > 0;
};

/** Height the strip takes from the bottom of the card; 0 without one. */
export const useStripHeight = (square: boolean): number => {
  const p = useProto();
  if (!p || (p.variant !== "strook" && p.variant !== "drie")) return 0;
  return square ? 110 : 170;
};

const Logo = ({ s, h, maxW }: { s: ProtoSponsor; h: number; maxW: number }) => (
  <img
    src={s.logoUrl}
    alt={s.name}
    style={{ height: h, maxWidth: maxW, objectFit: "contain" }}
  />
);

/** Variants A and C: a light strip under the card, inside the same canvas. */
export const SponsorStrip = ({ square }: { square: boolean }) => {
  const p = useProto();
  const h = useStripHeight(square);
  if (!p || !h) return null;
  const logos = p.sponsors.slice(0, p.variant === "drie" ? 3 : 1);
  return (
    <div
      style={{
        height: h,
        flexShrink: 0,
        background: "#ffffff",
        borderTop: `5px solid ${TOKENS.ink}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: square ? 32 : 48,
        padding: square ? "0 56px" : "0 72px",
        position: "relative",
        zIndex: 50,
      }}
    >
      <span
        style={{
          display: logos.length > 1 ? "none" : undefined,
          fontFamily: MONO_FONT,
          fontWeight: 700,
          fontSize: square ? 20 : 26,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          color: TOKENS.inkMuted,
          whiteSpace: "nowrap",
        }}
      >
        Met steun van
      </span>
      {logos.map((s) => (
        <Logo
          key={s.name}
          s={s}
          // Sanity logos are 2:1 canvases with white space around the mark.
          h={(square ? 0.62 : 1) * (logos.length > 1 ? 140 : 156)}
          maxW={(square ? 0.62 : 1) * (logos.length > 1 ? 280 : 560)}
        />
      ))}
    </div>
  );
};

/**
 * Variant B: the logo inside the look's own footer, on a white plate so a
 * coloured logo reads on any ground. Renders `fallback` in every other variant.
 */
export const FootSponsor = ({
  size,
  fallback = null,
  bare = false,
}: {
  size: number;
  fallback?: React.ReactNode;
  /** Logo only, no "Met steun van" label: for a tight footer row. */
  bare?: boolean;
}) => {
  const p = useProto();
  const s = p?.sponsors[0];
  if (p?.variant !== "voet" || !s) return <>{fallback}</>;
  return <SponsorPlate s={s} size={size} bare={bare} />;
};

/** Variant B in the W frame: the wordmark stays, the plate sits beside it. */
export const WithFootSponsor = ({
  size,
  children,
}: {
  size: number;
  children: React.ReactNode;
}) => {
  const p = useProto();
  const square = useContext(ProtoSquareContext);
  const s = p?.sponsors[0];
  if (p?.variant !== "voet" || !s) return <>{children}</>;
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 32 }}>
      <SponsorPlate s={s} size={square ? size * 0.8 : size} bare={square} />
      {children}
    </span>
  );
};

const SponsorPlate = ({
  s,
  size,
  bare = false,
}: {
  s: ProtoSponsor;
  size: number;
  bare?: boolean;
}) => {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: size * 0.35,
        background: "#ffffff",
        padding: `${size * 0.18}px ${size * 0.3}px`,
        border: `3px solid ${TOKENS.ink}`,
      }}
    >
      <span
        style={{
          display: bare ? "none" : undefined,
          fontFamily: MONO_FONT,
          fontWeight: 700,
          fontSize: size * 0.28,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: TOKENS.inkMuted,
          whiteSpace: "nowrap",
        }}
      >
        Met steun van
      </span>
      <Logo s={s} h={size} maxW={size * 5} />
    </span>
  );
};
