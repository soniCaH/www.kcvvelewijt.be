import type { PortableTextBlock } from "@portabletext/react";

type PortableTextChild = PortableTextBlock["children"][number];

/** An object of a custom Portable Text type (`pullQuote`, `eventFact`): any fields, one `_type`. */
type CustomObject = Exclude<PortableTextChild, { _type: "span" }>;

/**
 * A custom Portable Text object as the block a component's `value` takes. Sanity stores these in the
 * same array as the text blocks; the library types only the text block, so a story hands the
 * object through here instead of casting it through `unknown` (R07). A `_type` of `block` or `span`
 * is a type error: build a real text block as a `PortableTextBlock` instead.
 */
export const customBlock = <const T extends { _type: string }>(
  object: T & {
    _type: T["_type"] extends "block" | "span" ? never : T["_type"];
  },
): PortableTextBlock => {
  const arbitrary: CustomObject = object;
  return arbitrary as PortableTextBlock;
};
