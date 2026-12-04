import type { Preview } from "@storybook/nextjs-vite";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { mocked, sb } from "storybook/test";
import "../src/app/globals.css";
import { readPublicEnv } from "../src/lib/env/client";

// The public env vars are fixed at build, so a story that needs one (the
// Turnstile site key, #3902) sets it with `mocked(readPublicEnv)`. A spy keeps
// the real values everywhere else. Storybook's own restore only clears an
// `sb.mock` spy's return value, so `beforeEach` below resets it per story.
sb.mock(import("../src/lib/env/client.ts"), { spy: true });

// Storybook's preview iframe template ships hardcoded `<html lang="en">`
// (@storybook/builder-vite/input/iframe.html) — nothing in this directory
// ever overrides it. The app sets `lang="nl"` on `<html>` in
// `app/layout.tsx`, which is the source of truth. `hyphens: auto` picks its
// dictionary from `lang`, so an un-aligned preview hyphenates Dutch copy
// with English rules — a hyphenation baseline taken under the wrong
// language is not a baseline of what ships. Runs at module scope, before
// any story renders.
document.documentElement.lang = "nl";

const preview: Preview = {
  beforeEach: () => {
    mocked(readPublicEnv).mockReset();
  },
  initialGlobals: {
    viewport: { value: "responsive" },
  },
  parameters: {
    viewport: {
      options: {
        ...MINIMAL_VIEWPORTS,
        kcvvMobile: {
          name: "KCVV Mobile",
          styles: { width: "375px", height: "667px" },
        },
        // `StandingsTable.stories.tsx`'s `StickyColumnsPinned` play fixture
        // (#3146, review finding 7) needs the deleted E2E case's exact
        // 360px — measured 2026-09-25: `kcvvMobile` (375px) is 15px too
        // wide and the 8-column division stops overflowing at that width
        // (`scrollWidth === clientWidth`, table content fits), so it does
        // not reproduce the original condition.
        kcvvStandingsTablePhone: {
          name: "StandingsTable Phone (360)",
          styles: { width: "360px", height: "800px" },
        },
        // The organigram explorer's zoom-overflow play fixture (#3146,
        // review finding 2/7) needs the exact 1024px width the E2E case it
        // replaced used — no `MINIMAL_VIEWPORTS` entry or `kcvvMobile`
        // matches it. Named for the one consumer that needs it rather than
        // a generic "tablet" — `OrganigramExplorer.stories.tsx`'s
        // `ZoomOverflowsTheStage` is 1024px specifically because that is
        // where an 11-child fan fits unzoomed but overflows once scaled to
        // A++, not because it represents a real tablet breakpoint.
        kcvvExplorerStage: {
          name: "Organigram Explorer Stage (1024)",
          styles: { width: "1024px", height: "800px" },
        },
        // The organigram explorer's stage-bounds play fixtures (#3310): the
        // shortest phone the club supports (320x568, where the stage used
        // to run 418px past the dialog) and a 1440x900 desktop for the A++
        // case. `kcvvMobile` (375x667) already covers the middle one.
        kcvvExplorerPhone: {
          name: "Organigram Explorer Phone (320x568)",
          styles: { width: "320px", height: "568px" },
        },
        kcvvExplorerDesktop: {
          name: "Organigram Explorer Desktop (1440x900)",
          styles: { width: "1440px", height: "900px" },
        },
        // `VolledigOrganigram.stories.tsx`'s root-in-view play fixture (#3527):
        // the 390px phone the AC names, which no entry above matches.
        kcvvPhone390: {
          name: "KCVV Phone (390)",
          styles: { width: "390px", height: "844px" },
        },
        // `OrganigramSectionNav.stories.tsx`'s `SlotHeightMatchesTheChip*`
        // play fixtures need the exact 1280px the #3248 production
        // measurement used — no `MINIMAL_VIEWPORTS` entry reaches it.
        kcvvDesktop: {
          name: "KCVV Desktop (1280)",
          styles: { width: "1280px", height: "800px" },
        },
        // `EditorialHero.stories.tsx`'s event-strip play fixtures (#3908):
        // a width between `sm` (640) and `md` (768), where the strip's row
        // stops wrapping but a long venue still has to break inside its box.
        kcvvEventStripSm: {
          name: "Event strip sm (700)",
          styles: { width: "700px", height: "900px" },
        },
        // The full-bleed breakout play fixtures (#4028): the three widths the
        // issue names, where `--container-wide` (1040) meets a classic
        // scrollbar's ~15px and the wide breakout used to overflow.
        kcvvBreakout768: {
          name: "Breakout 768",
          styles: { width: "768px", height: "900px" },
        },
        kcvvBreakout900: {
          name: "Breakout 900",
          styles: { width: "900px", height: "900px" },
        },
        kcvvBreakout1040: {
          name: "Breakout 1040",
          styles: { width: "1040px", height: "900px" },
        },
      },
    },
    options: {
      storySort: {
        order: ["Foundation", "UI", "Features", "Layout", "Pages", "*"],
      },
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    // Storybook VR owns accessibility (#3188, decided 2026-09-25). `test:
    // "error"` makes @storybook/test-runner's own a11y integration reject
    // the story (failing the VR job) on any violation — see
    // node_modules/@storybook/test-runner/dist/setup-page-script.js, which
    // reads the "a11y" reporter every story render already populates via
    // @storybook/addon-a11y's preview hook, entirely independent of
    // @storybook/addon-vitest (never wired into `pnpm test`'s vitest.config.ts
    // in this repo, so this does NOT add a11y checks to Vitest or E2E).
    // `color-contrast` is the one rule disabled here, and only here: the
    // club has no WCAG conformance target — legibility is judged by eye, not
    // axe (#2395) — so contrast findings are excluded globally rather than
    // suppressed story-by-story. Every other rule gates. `region` stays off
    // (addon default) — no WCAG level is adopted by this.
    a11y: {
      test: "error",
      config: {
        rules: [{ id: "color-contrast", enabled: false }],
      },
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/",
        query: {},
        segments: [],
      },
      router: {
        basePath: "",
      },
      // Force `unoptimized: true` on every <Image /> in Storybook. Without
      // this, Next/Image emits a 10-entry `srcset` with width-keyed URLs
      // (`?w=384`, `?w=640`, ...); when the VR runner resizes the viewport
      // across mobile/tablet/desktop, the browser re-selects a different
      // srcset candidate at each step and issues a fresh request per
      // image — and because `<img>` cache keys include the query string,
      // each width re-runs the full fetch + decode pipeline even though
      // every variant resolves to identical bytes (`http-server` ignores
      // query params). Whichever decode happens to commit mid-screenshot
      // produces the intermittent NewsGrid 2x2 tile diffs in #1731. With
      // `unoptimized: true`, every Image renders as a single `<img src>`
      // with no srcset, so a viewport change does not swap the candidate
      // by itself. The runner's own re-request (a per-story, per-viewport
      // query string, `freshImageDecodes` in test-runner.ts) is the only
      // fetch left, and it is deterministic. Storybook-only — production
      // builds still use the full Next/Image optimizer.
      image: {
        unoptimized: true,
      },
    },
  },
};

export default preview;
