"use client";

// PROTOTYPE (#3657) — throwaway. Every match moment × every look on one page,
// so the sponsor slot can be judged everywhere at once. Never merge.

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LOOKS } from "../looks/looks";
import { H, W, type ShareTheme } from "../looks/look-parts";
import { buildMatchContent, type TemplateId } from "../looks/share-content";
import { ShareBadgeContext } from "../shared/ShareFrame";
import { KickoffTemplate } from "../KickoffTemplate/KickoffTemplate";
import { HalftimeTemplate } from "../HalftimeTemplate/HalftimeTemplate";
import { FullTimeTemplate } from "../FullTimeTemplate/FullTimeTemplate";
import { GoalKcvvTemplate } from "../GoalKcvvTemplate/GoalKcvvTemplate";
import { GoalOpponentTemplate } from "../GoalOpponentTemplate/GoalOpponentTemplate";
import { SquarePreGameTemplate } from "../SquarePreGameTemplate/SquarePreGameTemplate";
import { SquareResultTemplate } from "../SquareResultTemplate/SquareResultTemplate";
import {
  PrototypeSponsorContext,
  SPONSOR_VARIANTS,
  type SponsorVariant,
  type TicketLayout,
} from "./PrototypeSponsor";

const MOMENTS: { id: TemplateId; name: string; square: boolean }[] = [
  { id: "kickoff", name: "Aftrap", square: false },
  { id: "halftime", name: "Rust", square: false },
  { id: "goal-kcvv", name: "Goal KCVV", square: false },
  { id: "goal-opponent", name: "Goal tegenstander", square: false },
  { id: "full-time", name: "Einde", square: false },
  { id: "square-pre-game", name: "Square voor", square: true },
  { id: "square-result", name: "Square uitslag", square: true },
];

const M = {
  matchName: "KCVV Elewijt — FC Opponent",
  score: "2 - 1",
  minute: "67",
  mood: "win" as const,
  competition: "3de Provinciale B",
  dateTime: "Zaterdag · 20:00",
  awayLogo: "/images/logo-flat.png",
  playerName: "Jan Peeters",
};

const renderW = (id: TemplateId) => {
  switch (id) {
    case "kickoff":
      return <KickoffTemplate {...M} />;
    case "halftime":
      return <HalftimeTemplate {...M} />;
    case "full-time":
      return <FullTimeTemplate {...M} />;
    case "goal-kcvv":
      return <GoalKcvvTemplate {...M} shirtNumber={9} />;
    case "goal-opponent":
      return <GoalOpponentTemplate {...M} />;
    case "square-pre-game":
      return <SquarePreGameTemplate {...M} />;
    case "square-result":
      return <SquareResultTemplate {...M} />;
    default:
      return null;
  }
};

const ROWS = [
  ...LOOKS.map((l) => ({ id: l.id as string, name: l.name })),
  { id: "wedstrijd", name: "W · Wedstrijd" },
];

const SCALES = [0.2, 0.35, 0.5];

export const SponsorGrid = ({
  sponsors,
}: {
  sponsors: { name: string; logoUrl: string; tier: string }[];
}) => {
  const router = useRouter();
  const params = useSearchParams();
  const ids = SPONSOR_VARIANTS.map((v) => v.id);
  const raw = params.get("variant") as SponsorVariant | null;
  const variant: SponsorVariant = raw && ids.includes(raw) ? raw : "voet";
  const ticketRaw = params.get("ticket");
  const ticket: TicketLayout =
    ticketRaw === "huidig" || ticketRaw === "stapel" ? ticketRaw : "rij";
  const setTicket = (t: TicketLayout) => {
    const next = new URLSearchParams(params);
    next.set("ticket", t);
    router.replace(`?${next.toString()}`, { scroll: false });
  };
  const [theme, setTheme] = useState<ShareTheme>("licht");
  const [scale, setScale] = useState(SCALES[0]!);
  const [first, setFirst] = useState(0);
  const picked = [...sponsors.slice(first), ...sponsors.slice(0, first)];

  const go = (step: number) => {
    const i = (ids.indexOf(variant) + step + ids.length) % ids.length;
    const next = new URLSearchParams(params);
    next.set("variant", ids[i]!);
    router.replace(`?${next.toString()}`, { scroll: false });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const label = SPONSOR_VARIANTS.find((v) => v.id === variant)!.name;

  return (
    <PrototypeSponsorContext.Provider
      value={{ variant, sponsors: picked, ticket }}
    >
      <div className="bg-cream min-h-screen p-6 pb-32">
        <div className="mb-6 flex flex-wrap items-center gap-6 font-mono text-sm">
          <strong>PROTOTYPE #3657 · sponsor op /share</strong>
          <label className="flex items-center gap-2">
            Logo
            <select
              value={first}
              onChange={(e) => setFirst(Number(e.target.value))}
              className="border-ink border-2 bg-white px-2 py-1"
            >
              {sponsors.map((s, i) => (
                <option key={s.name} value={i}>
                  {s.name} ({s.tier || "geen tier"})
                </option>
              ))}
            </select>
          </label>
          <span className="flex gap-2">
            {(["licht", "donker"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
                className="border-ink aria-pressed:bg-ink aria-pressed:text-cream border-2 px-2 py-1"
              >
                {t}
              </button>
            ))}
          </span>
          <span className="flex items-center gap-2">
            Ticket
            {(["huidig", "rij", "stapel"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={ticket === t}
                onClick={() => setTicket(t)}
                className="border-ink aria-pressed:bg-ink aria-pressed:text-cream border-2 px-2 py-1"
              >
                {t}
              </button>
            ))}
          </span>
          <span className="flex gap-2">
            {SCALES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scale === s}
                onClick={() => setScale(s)}
                className="border-ink aria-pressed:bg-ink aria-pressed:text-cream border-2 px-2 py-1"
              >
                {Math.round(s * 100)}%
              </button>
            ))}
          </span>
        </div>
        {ROWS.map((row) => (
          <section key={row.id} className="mb-10">
            <h2 className="mb-3 font-mono text-lg font-bold">{row.name}</h2>
            <div className="flex flex-wrap items-start gap-4">
              {MOMENTS.map((m) => {
                const look = LOOKS.find((l) => l.id === row.id);
                const format = m.square ? "square" : "story";
                return (
                  <figure key={m.id} className="m-0">
                    <figcaption className="mb-1 font-mono text-xs">
                      {m.name}
                    </figcaption>
                    <div
                      style={{
                        width: W * scale,
                        height: H[format] * scale,
                        overflow: "hidden",
                        outline: "1px solid rgba(0,0,0,.2)",
                      }}
                    >
                      <div
                        style={{
                          transform: `scale(${scale})`,
                          transformOrigin: "top left",
                        }}
                      >
                        {look ? (
                          <look.Component
                            content={buildMatchContent({
                              ...M,
                              template: m.id,
                              squad: "A",
                            })}
                            format={format}
                            theme={theme}
                            wash="normaal"
                            coverMode="foto"
                            blocks={{}}
                            fallbackIndex={0}
                          />
                        ) : (
                          <ShareBadgeContext.Provider value="A">
                            {renderW(m.id)}
                          </ShareBadgeContext.Provider>
                        )}
                      </div>
                    </div>
                  </figure>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {process.env.NODE_ENV !== "production" && (
        <div className="bg-ink text-cream fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-full px-4 py-2 font-mono text-sm shadow-2xl">
          <button type="button" onClick={() => go(-1)} aria-label="Vorige">
            ←
          </button>
          <span>{label}</span>
          <button type="button" onClick={() => go(1)} aria-label="Volgende">
            →
          </button>
        </div>
      )}
    </PrototypeSponsorContext.Provider>
  );
};
