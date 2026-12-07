/**
 * The Tap Target Rule (DESIGN.md, #3196, re-homed from the E2E layer by #4008): an icon-only control answers
 * to a 44 x 44 hit area, and that hit area never lands on a neighbouring control. Several controls get their
 * hit area from an invisible `::before` (the `hit-area` utility), which does not change
 * `getBoundingClientRect`, so the only honest measurement is `elementFromPoint` in a real browser at a real
 * viewport. `@storybook/addon-vitest` mounts a story in real Chromium, so this runs in a `play` against a
 * fixture that guarantees the control, never against live data.
 */
import { expect } from "storybook/test";

const INTERACTIVE =
  'a[href],button,input,select,textarea,[role="button"],[role="combobox"],[role="link"],[role="tab"],[role="menuitem"]';

export interface HitMeasurement {
  width: number;
  height: number;
  /** Share of sample points in the 44 x 44 square around the centre that resolve to the control. */
  coverage: number;
  /** Other interactive elements the hit area geometrically reaches. */
  overlaps: string[];
}

const isStickyOrFixed = (node: Element | null): boolean => {
  if (!node) return false;
  const { position } = getComputedStyle(node);
  return (
    position === "sticky" ||
    position === "fixed" ||
    isStickyOrFixed(node.parentElement)
  );
};

export const measureHitArea = (el: HTMLElement): HitMeasurement => {
  // Scroll only when the whole 44 x 44 hit square around the control's centre is not already inside the
  // viewport, and never scroll a control whose own or ancestor `position` is `sticky` or `fixed`: measure
  // those where they stand. `behavior: "instant"` is load-bearing: the site sets a smooth scroll behavior on
  // `html`, and "auto" would animate, so the next read would land mid-flight.
  if (!isStickyOrFixed(el)) {
    const pre = el.getBoundingClientRect();
    const half = 22;
    const cx0 = pre.left + pre.width / 2;
    const cy0 = pre.top + pre.height / 2;
    const fits =
      cx0 - half >= 0 &&
      cy0 - half >= 0 &&
      cx0 + half <= window.innerWidth &&
      cy0 + half <= window.innerHeight;
    if (!fits) {
      el.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "instant",
      });
    }
  }

  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const hits = (x: number, y: number) => {
    const at = document.elementFromPoint(x, y);
    return !!at && (at === el || el.contains(at));
  };
  // Walk out from the centre along its row and column until a point stops resolving to the control: the real
  // extents, pseudo-element included. Hit testing resolves whole pixels, so walk whole pixels from a rounded
  // centre.
  const px = Math.round(cx);
  const py = Math.round(cy);
  const reach = (dx: number, dy: number) => {
    const firstMiss = Array.from({ length: 60 }, (_, i) => i + 1).findIndex(
      (k) => !hits(px + dx * k, py + dy * k),
    );
    return firstMiss === -1 ? 60 : firstMiss;
  };
  const [l, rt, t, b] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)];
  const left = px - l;
  const right = px + rt + 1;
  const top = py - t;
  const bottom = py + b + 1;

  // 15 x 15 probes, 3px apart, from 20.5px before the centre.
  const grid = Array.from({ length: 15 }, (_, i) => -20.5 + i * 3);
  const probes = grid.flatMap((dx) => grid.map((dy) => hits(cx + dx, cy + dy)));
  const covered = probes.filter(Boolean).length;

  // A pseudo-element hit area hides what sits under it from `elementFromPoint`, so look geometrically, then
  // confirm the neighbour is really there by probing with the control's own pointer-events off.
  const overlaps: string[] = [];
  for (const other of document.querySelectorAll<HTMLElement>(INTERACTIVE)) {
    if (other === el || el.contains(other) || other.contains(el)) continue;
    const q = other.getBoundingClientRect();
    if (!q.width || !q.height) continue;
    const ow = Math.min(right, q.right) - Math.max(left, q.left);
    const oh = Math.min(bottom, q.bottom) - Math.max(top, q.top);
    if (ow <= 0.5 || oh <= 0.5) continue;
    const previous = el.style.pointerEvents;
    el.style.pointerEvents = "none";
    const under = document.elementFromPoint(
      Math.max(left, q.left) + ow / 2,
      Math.max(top, q.top) + oh / 2,
    );
    el.style.pointerEvents = previous;
    if (under && (under === other || other.contains(under))) {
      overlaps.push(
        `${other.tagName.toLowerCase()}[${other.getAttribute("aria-label") ?? ""}] ${Math.round(ow)}x${Math.round(oh)}`,
      );
    }
  }
  return {
    width: l + rt + 1,
    height: t + b + 1,
    // Unrounded: 224 of 225 samples must not round up to a passing 100.
    coverage: (100 * covered) / probes.length,
    overlaps,
  };
};

export const expectTapTarget = (control: HTMLElement) => {
  const m = measureHitArea(control);
  expect(m.width, "hit width").toBeGreaterThanOrEqual(44);
  expect(m.height, "hit height").toBeGreaterThanOrEqual(44);
  expect(m.coverage, "44 x 44 square resolves to the control").toBe(100);
  expect(m.overlaps, "hit area reaches another control").toEqual([]);
};
