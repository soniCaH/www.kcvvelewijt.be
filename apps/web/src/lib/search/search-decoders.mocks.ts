import { onTestFinished, vi } from "vitest";

/**
 * Makes the next `import("@/lib/search/search-decoders")` fail, as a chunk that
 * never arrives does in production. It fakes `effect`, the npm package the real
 * decoders load, so no module of ours is mocked; the test's end restores it.
 */
export const failDecoderChunk = () => {
  vi.doMock("effect", () => {
    throw new Error("decoder chunk failed to load");
  });
  vi.resetModules();
  onTestFinished(async () => {
    vi.doUnmock("effect");
    vi.resetModules();
    await import("@/lib/search/search-decoders");
  });
};
