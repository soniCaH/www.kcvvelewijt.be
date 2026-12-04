import "vitest";

// Vitest 5's `@vitest/browser` types merge a second `toHaveTextContent` into
// every `Assertion`, one that takes only `string | number`. It reaches every
// file that imports `vitest`, and it hides the `RegExp` form that
// `@testing-library/jest-dom` types and happy-dom tests rely on. One overload
// that takes all three forms keeps both sets of tests type-safe (#3975).
// RegExp and partial matching hold only for the jest-dom runtime (happy-dom
// unit tests). In browser mode, `expect.element(...)` compares `String(text)`
// exactly, so a RegExp there always fails; the types cannot tell the two apart.
declare module "vitest" {
  interface Assertion<R extends void | Promise<void> = void, T = unknown> {
    toHaveTextContent(
      text?: string | number | RegExp,
      options?: { normalizeWhitespace: boolean },
    ): R;
  }
}
