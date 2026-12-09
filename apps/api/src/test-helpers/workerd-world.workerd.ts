/**
 * The workerd world for the scenario files: the real `PSD_CACHE` binding,
 * emptied before each run, because the Cloudflare pool keeps KV between the
 * tests of one file (#3980, #4081). Imported by `*.workerd.test.ts` files only.
 */
import { env } from "cloudflare:test";
import type { KvWorld } from "./kv-world";

export const workerdWorld: KvWorld = {
  freshKv: async () => {
    const { keys } = await env.PSD_CACHE.list();
    await Promise.all(keys.map((key) => env.PSD_CACHE.delete(key.name)));
    return env.PSD_CACHE;
  },
};
