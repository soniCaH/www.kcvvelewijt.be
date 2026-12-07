// apps/web/src/components/design-system/tests/MonoStar.test.tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MonoStar } from "@/components/design-system";

describe("MonoStar", () => {
  it("renders the jersey-deep star as decoration, hidden from assistive tech", () => {
    const { container } = render(<MonoStar />);
    const star = container.firstElementChild;
    expect(star).toHaveTextContent("★");
    expect(star).toHaveAttribute("aria-hidden", "true");
    expect(star).toHaveClass("text-jersey-deep");
  });

  it("lifts the glyph in em so it scales with the caps text beside it", () => {
    const { container } = render(<MonoStar />);
    expect(container.firstElementChild?.className).toContain(
      "translateY(-0.08em)",
    );
  });
});
