// apps/web/src/components/design-system/tests/ScrollHint.test.tsx
import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScrollOverlay, ScrollRail } from "@/components/design-system";

const mockScrollDimensions = (scrollWidth: number, clientWidth: number) => {
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    value: scrollWidth,
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    value: clientWidth,
  });
};

describe("ScrollHint, through the design-system barrel", () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  });

  it("a rail names its track and holds its children", () => {
    render(
      <ScrollRail ariaLabel="Ploegen">
        <span>U13</span>
      </ScrollRail>,
    );
    expect(screen.getByLabelText("Ploegen")).toHaveTextContent("U13");
  });

  it("an overlay mounts a scroll arrow only when the content overflows", () => {
    mockScrollDimensions(400, 400);
    const fits = render(
      <ScrollOverlay>
        <span>Item</span>
      </ScrollOverlay>,
    );
    expect(screen.queryByLabelText("Scroll right")).not.toBeInTheDocument();
    fits.unmount();

    mockScrollDimensions(900, 400);
    render(
      <ScrollOverlay>
        <span>Item</span>
      </ScrollOverlay>,
    );
    expect(screen.getByLabelText("Scroll right")).toBeInTheDocument();
  });
});
