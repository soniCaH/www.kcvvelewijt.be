import { TOKENS } from "@/lib/og/share-tokens";
import { MONO_FONT } from "../constants";
import { SponsorPlate, useShareSponsor } from "../shared/ShareSponsor";
import {
  accentOf,
  Block,
  Canvas,
  Crest,
  Cta,
  Detail,
  Grain,
  Hero,
  Info,
  LookPhoto,
  RuleKicker,
  Tape,
  Title,
  type LookProps,
} from "./look-parts";
import { unclash } from "./share-content";
import { PINNED_Z } from "./block-layout";

/**
 * B · Plakboek — paper ground, the photo taped on as a print. Donker is
 * dark-green paper with cream text and a warm accent (#3509).
 */
export const PlakboekLook = ({
  content,
  format,
  theme,
  coverMode,
  blocks,
  fallbackIndex,
}: LookProps) => {
  const dark = theme === "donker";
  const sq = format === "square";
  const sponsor = useShareSponsor();
  const ground = dark ? TOKENS.jerseyDeepDark : TOKENS.cream;
  const text = dark ? TOKENS.cream : TOKENS.ink;
  const soft = dark ? "rgba(245,241,230,0.86)" : TOKENS.inkSoft;
  const accent = accentOf(theme);
  const chip = unclash(content, ground);

  const label = (
    <span
      style={{
        display: "inline-block",
        background: chip.fill,
        color: chip.onFill,
        border:
          chip.fill === TOKENS.cream ? `4px solid ${TOKENS.ink}` : undefined,
        transform: "rotate(-1deg)",
        boxShadow: `6px 6px 0 ${TOKENS.ink}`,
        padding: sq ? "10px 22px" : "14px 30px",
        fontFamily: MONO_FONT,
        fontWeight: 700,
        fontSize: sq ? 26 : 34,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
      }}
    >
      {content.label}
    </span>
  );

  // Two 220px tapes touch on the 500px square print.
  const narrowTape = sq && { width: 150 };

  // `h` "100%" = the print takes the room the story's text leaves.
  const print = (w: number, h: number | "100%", rotate: number) => (
    <div
      style={{
        position: "relative",
        width: w,
        height: h,
        background: "#ffffff",
        padding: 22,
        transform: `rotate(${rotate}deg)`,
        boxShadow: "0 18px 40px rgba(10,10,10,0.25)",
        flexShrink: 0,
      }}
    >
      <Tape
        color={TOKENS.warm}
        rotate={-8}
        style={{ top: -26, left: 40, ...narrowTape }}
      />
      <Tape
        color={TOKENS.creamDeep}
        rotate={6}
        style={{ top: -26, right: 40, ...narrowTape }}
      />
      <div style={{ position: "relative", width: "100%", height: "100%" }}>
        <LookPhoto
          look="plakboek"
          content={content}
          coverMode={coverMode}
          fallbackIndex={fallbackIndex}
        />
      </div>
    </div>
  );

  if (sq)
    return (
      <Canvas format={format} bg={ground}>
        <Grain />
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            gap: 48,
            padding: "72px 64px",
            zIndex: 2,
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            {print(500, 640, -2.5)}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 28,
              flex: 1,
              justifyContent: "center",
            }}
          >
            <Block
              id="tekst"
              blocks={blocks}
              style={{ display: "flex", flexDirection: "column", gap: 28 }}
            >
              <div style={{ alignSelf: "flex-start" }}>{label}</div>
              {(content.hero || content.detail !== "none") && (
                <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                  {content.hero && (
                    <Hero content={content} color={text} size={0.45} />
                  )}
                  {content.detail !== "none" && (
                    <Detail
                      content={content}
                      color={accent}
                      size={content.hero ? 0.47 : 0.55}
                    />
                  )}
                </div>
              )}
              <Title
                runs={content.title}
                size={66}
                color={text}
                accent={accent}
              />
              <Info lines={content.info} color={soft} size={24} />
            </Block>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 16,
                marginTop: 12,
                zIndex: PINNED_Z,
              }}
            >
              {!sponsor && <Crest size={64} squad={content.squad} />}
              <Cta color={accent} size={20} />
            </div>
          </div>
          {sponsor && (
            // The text column is too narrow for crest, squad and plate in one
            // row: with a Matchbal they move to a strip across the bottom.
            <div
              style={{
                position: "absolute",
                left: 64,
                right: 64,
                bottom: 48,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                zIndex: PINNED_Z,
              }}
            >
              <Crest size={64} squad={content.squad} />
              <SponsorPlate size={64} square />
            </div>
          )}
        </div>
      </Canvas>
    );

  return (
    <Canvas format={format} bg={ground}>
      <Grain />
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          padding: "72px 72px 80px",
          gap: 40,
          zIndex: 2,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Block id="label" blocks={blocks} style={{ display: "flex" }}>
            {label}
          </Block>
          <div style={{ display: "flex", zIndex: PINNED_Z }}>
            <Crest size={104} squad={content.squad} />
          </div>
        </div>
        <Block id="titel" blocks={blocks}>
          <Title runs={content.title} size={112} color={text} accent={accent} />
        </Block>
        {content.hero && (
          <Block id="hero" blocks={blocks}>
            <Hero content={content} color={text} size={0.8} />
          </Block>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginTop: 24,
            flex: 1,
            minHeight: 0,
            paddingBottom: 24,
          }}
        >
          {print(880, "100%", -2)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Block
            id="info"
            blocks={blocks}
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 24,
            }}
          >
            <Info lines={content.info} color={soft} size={32} />
            {content.detail !== "none" && (
              <Detail content={content} color={accent} size={0.7} />
            )}
          </Block>
          {sponsor && (
            <div style={{ display: "flex", justifyContent: "center" }}>
              <SponsorPlate size={104} square={false} />
            </div>
          )}
          <div style={{ zIndex: PINNED_Z }}>
            <RuleKicker
              text="Meer op kcvvelewijt.be"
              color={accent}
              size={30}
            />
          </div>
        </div>
      </div>
    </Canvas>
  );
};
