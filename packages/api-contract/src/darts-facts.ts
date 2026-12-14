/**
 * EK Darts facts and helpers both apps read (#3812). `dartsFacts` is
 * `darts.json` (the date, hours, price and account) and the functions read it,
 * so the web page, the form and the worker's mails never hold a second
 * hand-typed copy. The file lives here, not in an app, because no app imports
 * another app (#3985).
 */
import dartsFactsJson from "./darts.json";

export const dartsFacts = dartsFactsJson;

/**
 * The id of the format video's section on /darts (#4145). The page sets it and
 * mail 2 links to it, so the link cannot point at an anchor that is gone.
 */
export const DARTS_VIDEO_ANCHOR = "verloop-video";

const BRUSSELS_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Brussels",
});

/**
 * The signup closes by itself once the event day is over. Compared as a
 * Brussels calendar day (`YYYY-MM-DD` sorts as text) so the form stays open
 * for the whole of the event date. Always call at request time, never at build.
 */
export const isDartsSignupClosed = (eventIso: string, now: Date): boolean =>
  BRUSSELS_DAY.format(now) > eventIso;

/**
 * "€30" out of the file's `prijs.tekst` ("€ 30 per ploeg"). Falls back to the
 * whole text rather than guess when the file is reworded.
 */
export const dartsPriceAmount = (priceText: string): string => {
  const match = /€\s*(\d+(?:[.,]\d+)?)/.exec(priceText);
  return match ? `€${match[1]}` : priceText;
};
