/**
 * Where the KV of one scenario run lives (#3980, #4081). A scenario file takes
 * a `KvWorld`: on Node it is an in-memory namespace, in workerd it is the real
 * `PSD_CACHE` binding (`workerd-world.workerd.ts`), emptied before each run
 * because the Cloudflare pool keeps KV between the tests of one file.
 */
import { memoryNamespace } from "../cache/kv-cache";

export interface KvWorld {
  /** A fresh, empty namespace per call. */
  readonly freshKv: () => Promise<KVNamespace>;
}

/** The Node world: a fresh in-memory namespace per run. */
export const nodeWorld: KvWorld = { freshKv: async () => memoryNamespace() };
