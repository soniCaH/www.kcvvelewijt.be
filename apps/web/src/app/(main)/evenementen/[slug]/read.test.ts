/**
 * The one not-found condition of `/evenementen/[slug]` (#2968): a missing
 * document, or one whose `dateStart` was cleared in Studio.
 */
import { describe, expect, it } from "vitest";
import type { EventDetailVM } from "@/lib/repositories/event.repository";
import { isEventNotFound } from "./read";

const event = (over: Partial<EventDetailVM> = {}): EventDetailVM => ({
  id: "event-1",
  updatedAt: "2026-04-01T12:00:00Z",
  title: "Spaghetti-avond",
  slug: "spaghetti-avond",
  eventType: "Clubevent",
  dateStart: "2026-04-15T18:00:00Z",
  dateEnd: null,
  location: null,
  coverImageUrl: null,
  coverImageAlt: null,
  externalLink: null,
  ...over,
});

describe("isEventNotFound", () => {
  it("is not found when no document has the slug", () => {
    expect(isEventNotFound(null)).toBe(true);
  });

  it("is not found when the start date was cleared (GROQ projects it as an empty string)", () => {
    expect(isEventNotFound(event({ dateStart: "" }))).toBe(true);
  });

  it("is found for an event with a start date", () => {
    expect(isEventNotFound(event())).toBe(false);
  });
});
