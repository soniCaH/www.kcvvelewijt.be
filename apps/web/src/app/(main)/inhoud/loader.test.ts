/**
 * The `/inhoud` loader over `SanityService.layerTest` (#3995, ADR 0003): the
 * rows are typed by Sanity typegen, the real mappers and `buildSiteContents`
 * run, and a failed read leaves its group out without touching the others.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { ARTICLES_PAGINATED_QUERY } from "@/lib/repositories/article.repository";
import { EVENTS_QUERY } from "@/lib/repositories/event.repository";
import { PAGES_QUERY } from "@/lib/repositories/page.repository";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityService } from "@/lib/sanity/sanity-service";
import type {
  EVENTS_QUERY_RESULT,
  PAGES_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadInhoudPage } from "./loader";

type SanityRows = Parameters<typeof SanityService.layerTest>[0];

const teams: TEAMS_QUERY_RESULT = [
  {
    _id: "team-a",
    psdId: null,
    name: "KCVV Elewijt",
    displayName: "A-kern",
    slug: "eerste-elftallen-a",
    age: "A",
    division: "3NA",
    divisionFull: "Eerste Elftal A – 3e Nat. A",
    teamImageUrl: null,
  },
];

const events: EVENTS_QUERY_RESULT = [
  {
    id: "event-1",
    title: "Mosselfestijn 2026",
    slug: "mosselfestijn-2026",
    eventType: "Clubevent",
    dateStart: "2026-09-04T17:00:00Z",
    dateEnd: null,
    location: null,
    featuredOnHome: false,
    href: "/evenementen/mosselfestijn-2026",
    coverImageUrl: null,
  },
];

const pages: PAGES_QUERY_RESULT = [
  {
    id: "page-1",
    title: "Praktische Informatie",
    slug: "praktische-informatie",
    updatedAt: "2026-02-07T12:00:00Z",
  },
];

const load = (rows: SanityRows) =>
  loadInhoudPage().pipe(Effect.provide(SanityService.layerTest(rows)));

const titles = (data: { groups: { id: string; entries: unknown[] }[] }) =>
  data.groups.map((g) => g.id);

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadInhoudPage", () => {
  it.effect("assembles a group per read, linking each entry", () =>
    Effect.gen(function* () {
      const data = yield* load({
        [TEAMS_QUERY]: teams,
        [ARTICLES_PAGINATED_QUERY]: [],
        [EVENTS_QUERY]: events,
        [PAGES_QUERY]: pages,
      });
      expect(titles(data)).toEqual(["ploegen", "evenementen", "clubpaginas"]);
      expect(data.groups[0]?.entries[0]).toMatchObject({
        href: "/ploegen/eerste-elftallen-a",
      });
    }),
  );

  it.effect("prints no group at all when every read is empty", () =>
    Effect.gen(function* () {
      const data = yield* load({
        [TEAMS_QUERY]: [],
        [ARTICLES_PAGINATED_QUERY]: [],
        [EVENTS_QUERY]: [],
        [PAGES_QUERY]: [],
      });
      expect(data.groups).toEqual([]);
    }),
  );

  it.effect("leaves out the group whose read failed and keeps the rest", () =>
    Effect.gen(function* () {
      // No answer for the articles: that read dies, the others carry on.
      const data = yield* load({
        [TEAMS_QUERY]: teams,
        [EVENTS_QUERY]: events,
        [PAGES_QUERY]: pages,
      });
      expect(titles(data)).toEqual(["ploegen", "evenementen", "clubpaginas"]);
      expect(console.warn).toHaveBeenCalled();
    }),
  );
});
