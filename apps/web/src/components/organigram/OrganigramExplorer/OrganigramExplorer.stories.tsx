import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, within, userEvent, expect, waitFor } from "storybook/test";
import { expectTapTarget } from "@test-storybook/tapTarget";
import { OrganigramExplorer } from "./OrganigramExplorer";
import { explorerFixture } from "./organigram-explorer.fixture";

const meta = {
  title: "Features/Organigram/OrganigramExplorer",
  component: OrganigramExplorer,
  parameters: { layout: "fullscreen" },
  args: { nodes: explorerFixture, open: true, onClose: fn() },
  tags: ["autodocs", "vr"],
} satisfies Meta<typeof OrganigramExplorer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default opening view — lands on the primary top node (Voorzitter, 11 children). */
export const Opening: Story = {};

/** The synthetic club root — reachable via the breadcrumb; shows both top lines (GC + Voorzitter). */
export const ClubRoot: Story = {
  args: { initialFocusId: "club" },
};

/** A deep + wide node (TVJO, 12 children at level 4) — count-then-expand fan + breadcrumb. */
export const DeepWideNode: Story = {
  args: { initialFocusId: "tvjo" },
};

/** A node with many siblings — the sibling cycler + "n / N" indicator. */
export const ManySiblings: Story = {
  args: { initialFocusId: "secretaris" },
};

/** A vacant position centred — warm recruit chrome, no profile link. */
export const VacantNode: Story = {
  args: { initialFocusId: "ouderraad" },
};

/** A shared position centred — "N personen". */
export const SharedNode: Story = {
  args: { initialFocusId: "kledij" },
};

/**
 * A long title AND a long holder name: neither may be clipped. A wrapping holder
 * line used to push "Website & Communicatie" out of its fixed-height card, and
 * truncating the name only moved the clip onto it. Geometry, so these are play
 * assertions on the real layout, at the narrowest phone the club supports
 * (320px) and on desktop: the title and the name both read in full, the card
 * growing by the extra line.
 */
const LONG_HOLDER = "Kevin Van Ransbeeck-Vandenbroucke";
const longHolderNodes = explorerFixture.map((node) =>
  node.id === "website"
    ? { ...node, members: [{ id: "long", name: LONG_HOLDER }] }
    : node,
);

const expectTitleAndNameRead = async (canvasElement: HTMLElement) => {
  const card = await within(canvasElement).findByTestId("spotlight-node-card");
  const title = card.firstElementChild as HTMLElement;
  const holder = card.lastElementChild as HTMLElement;
  await expect(title).toHaveTextContent("Website & Communicatie");
  // The label is upper-cased by CSS; the DOM text is the name as written.
  await expect(holder).toHaveTextContent(LONG_HOLDER);
  // Nothing cut: no ellipsis, no clamped overflow, nothing outside the card.
  await expect(title.scrollHeight).toBeLessThanOrEqual(title.clientHeight);
  await expect(holder.scrollWidth).toBeLessThanOrEqual(holder.clientWidth);
  await expect(holder.scrollHeight).toBeLessThanOrEqual(holder.clientHeight);
  await expect(card.scrollHeight).toBeLessThanOrEqual(card.clientHeight);
  const box = card.getBoundingClientRect();
  const label = holder.getBoundingClientRect();
  await expect(label.bottom).toBeLessThanOrEqual(box.bottom);
  await expect(label.top).toBeGreaterThanOrEqual(box.top);
};

export const LongTitleAndLongNameAt320: Story = {
  tags: ["!vr"],
  args: { initialFocusId: "website", nodes: longHolderNodes },
  globals: { viewport: { value: "kcvvExplorerPhone" } },
  play: ({ canvasElement }) => expectTitleAndNameRead(canvasElement),
};

export const LongTitleAndLongNameOnDesktop: Story = {
  tags: ["!vr"],
  args: { initialFocusId: "website", nodes: longHolderNodes },
  globals: { viewport: { value: "kcvvExplorerDesktop" } },
  play: ({ canvasElement }) => expectTitleAndNameRead(canvasElement),
};

/**
 * Phase 4 (#2055) "trigger + consolidate": with `onOpenMember` wired, the centred
 * node shows a "Contactgegevens" trigger (opens the person's row in the `/hulp`
 * clubboek) instead of the inline profile link + shared-member list.
 */
export const WithContactTrigger: Story = {
  args: { onOpenMember: fn() },
};

/**
 * Re-homed from `apps/web/test/e2e/scroll-arrows.spec.ts`'s "organigram
 * explorer stage" case (#3146, deleted by this ticket) — review finding
 * #2577 part 6: the zoom control applies a CSS `transform: scale()` to the
 * stage's tree, which never changes the stage's own border box, so
 * `<ScrollOverlay>`'s `remeasureOn={[scaleStep]}` (a `transitionend`-driven
 * re-check, not a `ResizeObserver` one — a transform fires neither) is what
 * makes the arrow track a zoom-driven overflow at all. `Opening` lands on
 * the primary top node (11 children) — at the dedicated 1024px
 * `kcvvExplorerStage` viewport (review finding 7 — the addon's own
 * `setViewport()` from story `globals`, not a manual `vitest/browser` +
 * `page.viewport()`) it fits unzoomed and overflows once scaled to A++, so
 * the precondition (review finding 3) is asserted outright rather than
 * branched on: a real regression that made the stage overflow already at
 * rest, or never overflow even at A++, both fail this test now, where the
 * old before/after-only version would have silently passed the first case
 * and only caught the second. `!vr`.
 *
 * This story's `globals.viewport` is honoured by BOTH runners now (#3188,
 * review round 2): `@storybook/addon-vitest`'s own `setViewport()` for
 * `pnpm test:storybook`, and `.storybook/test-runner.ts`'s `preVisit` (a
 * `page.setViewportSize` from the same `globals.viewport.value`) for
 * `test-storybook` — so this needs no runner-specific opt-out tag.
 */
export const ZoomOverflowsTheStage: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvExplorerStage" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stage = canvas.getByLabelText("Organigram-verkenner");

    // Precondition, asserted unconditionally: no overflow, no arrow, at
    // rest (scale A). A component regression that overflows already here
    // must fail this test, not silently take the "already overflowing"
    // branch a conditional read would have.
    expect(stage.scrollWidth - stage.clientWidth).toBeLessThanOrEqual(10);
    expect(canvas.queryByLabelText("Scroll right")).not.toBeInTheDocument();

    await userEvent.click(
      // `exact` defaults to `true` already — "A++" would otherwise also
      // substring-match "A"/"A+", but the default string comparison is
      // exact, so no explicit option is needed (and `storybook/test`'s
      // `ByRoleOptions` type doesn't carry the `exact` field at all).
      canvas.getByRole("button", { name: "A++" }),
    );

    // The 300ms `transition-transform` must settle before `scrollWidth`
    // reflects the target scale — mirrors `OrganigramExplorer.tsx`'s own
    // comment on why `useScrollHint`'s `transitionend` listener (not its
    // immediate `remeasureOn` check) is what re-checks correctly here, and
    // the original E2E case's identical `waitForTimeout(500)`.
    await new Promise((resolve) => setTimeout(resolve, 600));
    await waitFor(
      () => {
        expect(stage.scrollWidth - stage.clientWidth).toBeGreaterThan(10);
      },
      { timeout: 3000 },
    );
    await expect(canvas.getByLabelText("Scroll right")).toBeVisible();
  },
};

/**
 * #3310 — the stage is a flex item of the `fixed inset-0` dialog, so its
 * bottom edge must never pass the dialog's. `<ScrollOverlay>`'s outer
 * wrapper is the flex item (only `className` reaches it), so a stage that
 * sizes only its track lets the wrapper grow to the content's height: the
 * track never overflows and the tree runs off the screen, unreachable.
 */
const stageBounds = (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const dialog = canvas.getByRole("dialog").getBoundingClientRect();
  const track = canvas.getByLabelText("Organigram-verkenner");
  const stage = (track.parentElement as HTMLElement).getBoundingClientRect();
  return { canvas, dialog, track, stage };
};

/** 320x568 — the tree is taller than the stage, so the track scrolls to reach every control (fan expanded). `!vr`. */
export const StageIsBoundedOnAShortPhone: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvExplorerPhone" } },
  play: async ({ canvasElement }) => {
    const { canvas, dialog, track, stage } = stageBounds(canvasElement);
    expect(stage.bottom).toBeLessThanOrEqual(dialog.bottom);
    expect(track.scrollHeight).toBeGreaterThan(track.clientHeight);

    // The root fan is capped (`childrenCap`, 7 of 11) behind a "+N meer" control.
    await userEvent.click(canvas.getByRole("button", { name: /meer$/ }));
    track.scrollTop = track.scrollHeight;
    const clipBottom = track.getBoundingClientRect().bottom;
    for (const control of canvas.getAllByRole("button")) {
      // Scrolled to the end, nothing hangs below the track's clip edge (the
      // top of the tree has scrolled up out of the track — that is the point).
      expect(control.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        clipBottom,
      );
    }
  },
};

/**
 * #3340 — 320x568 guarantees vertical overflow (the story above asserts it),
 * so the stage shows the bottom fade at rest, up to 24px tall, and it is gone
 * once scrolled to the end. The scroll is set directly with a `scroll` event,
 * never a smooth scroll (its animation is blank in a hidden tab); the hook's
 * own rAF-coalesced measurement is awaited through `waitFor`. `!vr`.
 */
export const BottomFadeFollowsTheVerticalScroll: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvExplorerPhone" } },
  play: async ({ canvasElement }) => {
    const { track } = stageBounds(canvasElement);
    const fade = () =>
      canvasElement.querySelector<HTMLElement>('[data-scroll-fade="bottom"]');

    expect(track.scrollHeight - track.clientHeight).toBeGreaterThan(24);
    await waitFor(() => expect(fade()).toBeInTheDocument());
    expect(fade()?.style.height).toBe("24px");

    track.scrollTop = track.scrollHeight;
    track.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(fade()).not.toBeInTheDocument());
  },
};

/** 375x667 — the stage used to run 23px past the dialog. `!vr`. */
export const StageIsBoundedOnAPhone: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvMobile" } },
  play: async ({ canvasElement }) => {
    const { dialog, stage } = stageBounds(canvasElement);
    expect(stage.bottom).toBeLessThanOrEqual(dialog.bottom);
  },
};

/**
 * 1440x900 at A++ — the stage reaches the dialog's bottom (no empty band) and
 * the scaled tree sits inside the track. Measured 2026-09-30: no fixture
 * overflows vertically at this size (`Opening`/`DeepWideNode` are ~530px tall
 * scaled, against an 810px stage), so this asserts the bounds, not a scroll —
 * the 320x568 story owns the vertical scroll. `!vr`.
 */
export const StageFillsTheDialogAtTheLargestZoom: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvExplorerDesktop" } },
  play: async ({ canvasElement }) => {
    const { canvas, dialog, track, stage } = stageBounds(canvasElement);
    expect(stage.bottom).toBeLessThanOrEqual(dialog.bottom);

    const tree = canvas.getByRole("group", { name: "Organisatiestructuur" });
    const unscaledWidth = tree.getBoundingClientRect().width;
    await userEvent.click(canvas.getByRole("button", { name: "A++" }));
    // The 300ms scale transition must settle before the tree's box is final.
    await waitFor(() => {
      expect(tree.getBoundingClientRect().width).toBeGreaterThan(unscaledWidth);
    });

    const scaled = stageBounds(canvasElement);
    // Stage reaches the dialog's bottom edge (border-2 = 2px) — no empty band.
    expect(scaled.dialog.bottom - scaled.stage.bottom).toBeLessThanOrEqual(2);
    expect(tree.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      track.getBoundingClientRect().bottom,
    );
  },
};

/**
 * The Tap Target Rule (DESIGN.md): the "Vorige functie" and "Volgende functie" sibling arrows answer to a
 * 44 x 44 hit area that never lands on another control. Geometry, so a `play` against the fixture's opening
 * node, never an E2E spec against `/hulp` (#4008). `!vr`: assertion-only.
 */
const expectSiblingArrowsAreTapTargets: Story["play"] = async ({
  canvasElement,
}) => {
  const canvas = within(canvasElement);
  for (const name of ["Vorige functie", "Volgende functie"]) {
    expectTapTarget(await canvas.findByRole("button", { name }));
  }
};

export const SiblingArrowsTapTargetsMobile: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvMobile" } },
  play: expectSiblingArrowsAreTapTargets,
};

export const SiblingArrowsTapTargetsDesktop: Story = {
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvDesktop" } },
  play: expectSiblingArrowsAreTapTargets,
};
