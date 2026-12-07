import { describe, expect, it } from "vitest";
import { customBlock } from "./portable-text";

describe("customBlock", () => {
  it("hands a custom Portable Text object through unchanged", () => {
    const object = { _type: "pullQuote", _key: "pq-1", body: [] };
    expect(customBlock(object)).toBe(object);
  });

  it("refuses a text block or a span at the type level", () => {
    // @ts-expect-error a `block` is built as a PortableTextBlock, not passed through here
    customBlock({ _type: "block", _key: "b", children: 1 });
    // @ts-expect-error a `span` is a child of a block, never a block of its own
    customBlock({ _type: "span", _key: "s", text: "x" });
  });
});
