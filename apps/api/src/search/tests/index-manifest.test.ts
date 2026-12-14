import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import { makeDurableKv } from "../../cache/kv-cache";
import { ManifestError, readManifest } from "../index-manifest";

const kvWith = (get: () => Promise<string | null>) =>
  makeDurableKv({ get } as unknown as KVNamespace).forDataset("production");

describe("readManifest (#2831) — unreadable is not empty", () => {
  it("reads an absent key as []", async () => {
    const ids = await Effect.runPromise(
      readManifest(kvWith(() => Promise.resolve(null))),
    );
    expect(ids).toEqual([]);
  });

  it("reads the stored ids, dropping non-strings", async () => {
    const ids = await Effect.runPromise(
      readManifest(kvWith(() => Promise.resolve('["a", 1, "b"]'))),
    );
    expect(ids).toEqual(["a", "b"]);
  });

  it.each([
    ["a KV error", () => Promise.reject(new Error("KV unavailable"))],
    ["a non-JSON value", () => Promise.resolve("not json{{{")],
    ["a non-array value", () => Promise.resolve('{"not":"an array"}')],
  ])("fails with ManifestError on %s", async (_label, get) => {
    const error = await Effect.runPromise(
      Effect.flip(readManifest(kvWith(get))),
    );
    expect(error).toBeInstanceOf(ManifestError);
    expect(error._tag).toBe("ManifestError");
    expect(error.message).not.toBe("");
  });
});
