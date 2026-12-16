import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import { makeDurableKv, memoryNamespace } from "../../cache/kv-cache";
import {
  addToManifest,
  listPendingIds,
  manifestKey,
  readManifest,
  reconcileManifest,
} from "../index-manifest";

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

const scoped = (ns: KVNamespace) => makeDurableKv(ns).forDataset(DATASET);

/** A store holding a manifest, plus markers written by the real `addToManifest`. */
const seed = async (manifest: string[], pending: string[] = []) => {
  const store = new Map([[manifestKey(DATASET), JSON.stringify(manifest)]]);
  const kv = scoped(memoryNamespace(store));
  await Effect.runPromise(
    Effect.forEach(pending, (id) => addToManifest(kv, id), { discard: true }),
  );
  return store;
};

/** A fake prune that records what it was given and confirms `confirmed`. */
const recordingPrune = (confirmed: readonly string[] = []) => {
  const calls: (readonly string[])[] = [];
  const prune = (tracked: readonly string[]) =>
    Effect.sync(() => {
      calls.push([...tracked].sort());
      return confirmed;
    });
  return { calls, prune };
};

const storedManifest = async (store: Map<string, string>) =>
  (
    await Effect.runPromise(readManifest(scoped(memoryNamespace(store))))
  ).sort();

const storedMarkers = async (store: Map<string, string>) =>
  (
    await Effect.runPromise(listPendingIds(scoped(memoryNamespace(store))))
  ).ids.sort();

describe("reconcileManifest (#4161) — the module owns the order", () => {
  it("skips prune and touches nothing when the manifest read fails", async () => {
    const store = await seed([], ["p"]);
    store.set(manifestKey(DATASET), "not json{{{");
    const { calls, prune } = recordingPrune();
    await Effect.runPromise(
      reconcileManifest(scoped(memoryNamespace(store)), ["c"], prune),
    );
    expect(calls).toEqual([]);
    expect(store.get(manifestKey(DATASET))).toBe("not json{{{");
    expect(await storedMarkers(store)).toEqual(["p"]);
  });

  it("absorbs pending markers: prune gets manifest ∪ marker ids, markers are deleted", async () => {
    const store = await seed(["a", "b"], ["b", "p"]);
    const { calls, prune } = recordingPrune();
    await Effect.runPromise(
      reconcileManifest(scoped(memoryNamespace(store)), [], prune),
    );
    expect(calls).toEqual([["a", "b", "p"]]);
    expect(await storedMarkers(store)).toEqual([]);
  });

  it("writes (tracked ∪ current) − confirmed as the next manifest", async () => {
    const store = await seed(["a", "gone"], ["p", "gone-too"]);
    const { prune } = recordingPrune(["gone", "gone-too", "never-tracked"]);
    await Effect.runPromise(
      reconcileManifest(scoped(memoryNamespace(store)), ["a", "c"], prune),
    );
    expect(await storedManifest(store)).toEqual(["a", "c", "p"]);
  });

  it("fails and keeps the markers when the manifest write fails", async () => {
    const store = await seed(["a"], ["p"]);
    const ns = {
      ...memoryNamespace(store),
      put: () => Promise.reject(new Error("KV write failed")),
    } as unknown as KVNamespace;
    const { prune } = recordingPrune();
    const error = await Effect.runPromise(
      Effect.flip(reconcileManifest(scoped(ns), ["c"], prune)),
    );
    expect(error._tag).toBe("ManifestError");
    expect(await storedMarkers(store)).toEqual(["p"]);
  });

  it("fails before the write and keeps manifest and markers when prune fails", async () => {
    const store = await seed(["a"], ["p"]);
    const error = await Effect.runPromise(
      Effect.flip(
        reconcileManifest(scoped(memoryNamespace(store)), ["c"], () =>
          Effect.fail("prune failed" as const),
        ),
      ),
    );
    expect(error).toBe("prune failed");
    expect(await storedManifest(store)).toEqual(["a"]);
    expect(await storedMarkers(store)).toEqual(["p"]);
  });

  it("gives prune the manifest ids only and keeps the markers when the marker list fails", async () => {
    const store = await seed(["a"], ["p"]);
    const ns = {
      ...memoryNamespace(store),
      list: () => Promise.reject(new Error("KV list failed")),
    } as unknown as KVNamespace;
    const { calls, prune } = recordingPrune();
    await Effect.runPromise(reconcileManifest(scoped(ns), ["c"], prune));
    expect(calls).toEqual([["a"]]);
    expect(await storedMarkers(store)).toEqual(["p"]);
    // The write still lands with the current ids; the unabsorbed marker stays out.
    expect(await storedManifest(store)).toEqual(["a", "c"]);
  });

  it("absorbs a marker list that spans more than one page", async () => {
    const store = await seed([], ["p1", "p2", "p3"]);
    const memory = memoryNamespace(store);
    // One key per page; the cursor is the index of the next key.
    const ns = {
      ...memory,
      list: async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
        const all = [...store.keys()]
          .filter((k) => k.startsWith(prefix))
          .sort();
        const at = Number(cursor ?? 0);
        return {
          keys: [{ name: all[at] }],
          list_complete: at + 1 >= all.length,
          cursor: String(at + 1),
          cacheStatus: null,
        };
      },
    } as unknown as KVNamespace;
    const { calls, prune } = recordingPrune();
    await Effect.runPromise(reconcileManifest(scoped(ns), [], prune));
    expect(calls).toEqual([["p1", "p2", "p3"]]);
    expect(await storedManifest(store)).toEqual(["p1", "p2", "p3"]);
    expect(await storedMarkers(store)).toEqual([]);
  });
});
