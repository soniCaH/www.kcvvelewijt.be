import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, type ReactNode } from "react";
import { expect, within, userEvent, waitFor } from "storybook/test";
import { SiteHeader } from "./SiteHeader";
import type { TeamNavVM } from "@/lib/repositories/team.repository";
import { teamDisplayName } from "@/lib/utils/team-display-name";

const makeTeam = (over: Partial<TeamNavVM>): TeamNavVM => ({
  id: over.slug ?? "team",
  name: over.name ?? "Team",
  displayName:
    over.displayName ??
    teamDisplayName({ slug: over.slug ?? "team", name: over.name ?? "Team" }),
  slug: over.slug ?? "team",
  age: over.age ?? null,
  psdId: null,
  division: null,
  divisionFull: null,
  teamImageUrl: null,
});

const meta = {
  title: "Layout/SiteHeader",
  component: SiteHeader,
  tags: ["autodocs", "vr"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SiteHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const seniorTeams: TeamNavVM[] = [
  makeTeam({ slug: "kcvv-elewijt-a", name: "KCVV Elewijt A" }),
  makeTeam({ slug: "kcvv-elewijt-b", name: "KCVV Elewijt B" }),
];

export const Default: Story = {
  args: { seniorTeams },
};

export const NoDynamicTeams: Story = {
  args: {},
};

/**
 * The width case the one-line-fit constraint is about (#2409): team names that
 * carry no "… A" suffix get no short form, so `seniorNavLabel` returns them
 * whole. The label string is *not* capped — the desktop row bounds each entry
 * in CSS (`max-w-[14ch] truncate`), so this is the widest the row can get
 * while the full name stays in the DOM for the link's accessible name.
 */
export const LongTeamNames: Story = {
  args: {
    seniorTeams: [
      makeTeam({ slug: "eerste-elftallen", name: "Eerste Elftallen" }),
      makeTeam({ slug: "tweede-elftallen", name: "Tweede Elftallen" }),
    ],
  },
};

/**
 * Renders the actual `<SiteHeader>` with its drawer opened via the hamburger
 * trigger. Locks down the real composition (drawer hero CTA, drawer nav,
 * close button) so divergence between the deployed site and the design system
 * fails the VR diff. Hamburger is only visible <1024px, so this story should
 * only be evaluated at the mobile/tablet VR viewports.
 */
export const DrawerOpen: Story = {
  args: { seniorTeams },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hamburger = canvas.queryByRole("button", { name: /open menu/i });
    if (hamburger) {
      await userEvent.click(hamburger);
    }
  },
};

/**
 * The production page's two clips (`root-document.tsx`: `overflow-x-clip` on
 * `<html>` and `<body>`), which the Storybook preview shell does not carry, and
 * a page tall enough to scroll behind the open menu. The scroll-lock check is
 * only meaningful when the root's overflow is not `visible` (#4036).
 */
const TallPageUnderProductionClips = ({
  children,
}: {
  children: ReactNode;
}) => {
  useEffect(() => {
    const clipped = [document.documentElement, document.body];
    clipped.forEach((el) => el.classList.add("overflow-x-clip"));
    return () =>
      clipped.forEach((el) => el.classList.remove("overflow-x-clip"));
  }, []);
  return (
    <>
      {children}
      <main aria-hidden="true" className="h-[3000px]" />
    </>
  );
};

/**
 * The sticky header stays pinned at the viewport top while the page scrolls (#2912, re-homed from the E2E
 * layer by #4008). Under the production clips a `clip` keeps the header's scroll container the viewport,
 * where `hidden` would park it at y:-1200. The page must really have scrolled before the header's position
 * means anything: a header read at 0 passes whether it is sticky or not. `!vr`: assertion-only.
 */
export const StaysPinnedWhileTheLongPageScrolls: Story = {
  args: { seniorTeams },
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvDesktop" } },
  decorators: [
    (Story) => (
      <TallPageUnderProductionClips>
        <Story />
      </TallPageUnderProductionClips>
    ),
  ],
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector("header");
    window.scrollTo({ top: 1200, behavior: "instant" });
    await waitFor(() => expect(window.scrollY).toBeGreaterThan(0));
    expect(
      header?.getBoundingClientRect().top,
      "the sticky header stays pinned at the viewport top",
    ).toBe(0);
  },
};

/** `window.scrollY` read once per animation frame, `count` frames in a row. */
const sampleScrollY = async (count: number): Promise<number[]> => {
  if (count === 0) return [];
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return [window.scrollY, ...(await sampleScrollY(count - 1))];
};

/**
 * The takeover freezes the page behind it, with a real wheel (#4036). A
 * programmatic `scrollBy` moves a locked page anyway, so only a real input
 * tells; `userEvent.wheel` from `vitest/browser` dispatches one through
 * Playwright. The wheel goes over the close button, a `fixed` bar the menu's own
 * scrollable `<nav>` cannot absorb, so a taller menu can never hide a broken
 * lock. Runs under `pnpm test:storybook` only.
 */
export const ScrollLockWhileMenuOpen: Story = {
  args: { seniorTeams },
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvMobile" } },
  decorators: [
    (Story) => (
      <TallPageUnderProductionClips>
        <Story />
      </TallPageUnderProductionClips>
    ),
  ],
  play: async ({ canvasElement }) => {
    // `vitest/browser` exists only inside Vitest Browser Mode; the flag below
    // is the one `@storybook/addon-vitest` itself checks. Plain Storybook and
    // the VR runner have no such input, so they skip the play (#4036).
    if (!(globalThis as { __vitest_browser__?: boolean }).__vitest_browser__)
      return;
    const { userEvent: pointer } = await import("vitest/browser");
    const canvas = within(canvasElement);
    const root = document.documentElement;
    const header = canvasElement.querySelector("header");
    // Headless Chromium paints no scrollbar, so this is 0 here; a classic
    // scrollbar's width is what the lock must keep reserved (DESIGN.md "The
    // Scroll Lock Rule"). The classic-scrollbar layout is measured by hand.
    const scrollbarWidth = window.innerWidth - root.clientWidth;

    await userEvent.click(canvas.getByRole("button", { name: /open menu/i }));
    const close = await canvas.findByRole("button", { name: /sluit menu/i });

    expect(root.style.paddingRight).toBe(`${scrollbarWidth}px`);

    await pointer.wheel(close, { delta: { y: 600 } });
    // Sample across frames: a leaking wheel scrolls within a few of them.
    const sampled = await sampleScrollY(12);
    expect(sampled, "no scroll behind the open takeover").toEqual(
      sampled.map(() => 0),
    );

    await userEvent.click(close);
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    expect(getComputedStyle(root).overflowX, "the #2912 clip is back").toBe(
      "clip",
    );
    expect(root.style.paddingRight).toBe("");

    await pointer.wheel(canvas.getByRole("button", { name: /open menu/i }), {
      delta: { y: 600 },
    });
    await waitFor(() => expect(window.scrollY).toBeGreaterThan(0));
    expect(
      header?.getBoundingClientRect().top,
      "the sticky header stays pinned",
    ).toBe(0);
  },
};
