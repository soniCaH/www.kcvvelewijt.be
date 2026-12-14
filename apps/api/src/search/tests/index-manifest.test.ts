import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import { makeDurableKv, memoryNamespace } from "../../cache/kv-cache";
import { manifestKey, readManifest } from "../index-manifest";

const DATASET = "production";

const kvHolding = (value?: string) =>
  makeDurableKv(
    memoryNamespace(
      new Map(value === undefined ? [] : [[manifestKey(DATASET), value]]),
    ),
  ).forDataset(DATASET);

// memoryNamespace cannot fail a read, so the KV error case gets its own stub.
const kvThatFails = makeDurableKv({
  get: () => Promise.reject(new Error("KV unavailable")),
} as unknown as KVNamespace).forDataset(DATASET);

describe("readManifest (#2831) — unreadable is not empty", () => {
  it("reads an absent key as []", async () => {
    expect(await Effect.runPromise(readManifest(kvHolding()))).toEqual([]);
  });

  it("reads the stored ids, dropping non-strings", async () => {
    expect(
      await Effect.runPromise(readManifest(kvHolding('["a", 1, "b"]'))),
    ).toEqual(["a", "b"]);
  });

  it.each([
    ["a KV error", kvThatFails],
    ["a non-JSON value", kvHolding("not json{{{")],
    ["a non-array value", kvHolding('{"not":"an array"}')],
  ])("fails with ManifestError on %s", async (_label, kv) => {
    const error = await Effect.runPromise(Effect.flip(readManifest(kv)));
    expect(error._tag).toBe("ManifestError");
  });
});
