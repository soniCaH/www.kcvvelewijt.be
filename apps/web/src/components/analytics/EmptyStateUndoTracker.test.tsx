import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";

import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";
import { EmptyStateUndoTracker } from "./EmptyStateUndoTracker";

describe("<EmptyStateUndoTracker>", () => {
  it("delegates a click on a marked filtered-EmptyState undo anywhere in the document to empty_state_undo, slugifying the facet", () => {
    render(<EmptyStateUndoTracker />);
    render(
      <button
        type="button"
        data-empty-state-undo-source="evenementen"
        data-empty-state-undo-facet="Jeugdwerking"
      >
        Toon alles
      </button>,
    );

    fireEvent.click(document.querySelector("[data-empty-state-undo-source]")!);

    expect(dataLayerEvents()).toHaveLength(1);
    expect(dataLayerEvents()).toContainEqual({
      event: "empty_state_undo",
      source: "evenementen",
      filter_type: "jeugdwerking",
    });
  });

  it("does not fire for a click outside any marked undo (a non-filtered EmptyState has no marker at all)", () => {
    render(<EmptyStateUndoTracker />);
    render(<p>Geen knop hier.</p>);

    fireEvent.click(document.querySelector("p")!);

    expect(dataLayerEvents()).toEqual([]);
  });

  it("renders no visible DOM of its own", () => {
    const { container } = render(<EmptyStateUndoTracker />);
    expect(container).toBeEmptyDOMElement();
  });
});
