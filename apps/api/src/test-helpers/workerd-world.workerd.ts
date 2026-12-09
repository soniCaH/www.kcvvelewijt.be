/**
 * The workerd world for the scenario files: the real `PSD_CACHE` binding,
 * emptied before each run, because the Cloudflare pool keeps KV between the
 * tests of one file (#3980, #4081). Imported by `*.workerd.test.ts` files only.
 */
import { env } from "cloudflare:test";
import type { KvWorld } from "./kv-world";

/** Deletes every key. `list` answers at most 1000 per page: follow the cursor. */
const emptyKv = async (cursor?: string): Promise<void> => {
  const page = await env.PSD_CACHE.list({ cursor });
  await Promise.all(page.keys.map((key) => env.PSD_CACHE.delete(key.name)));
  if (!page.list_complete) await emptyKv(page.cursor);
};

export const workerdWorld: KvWorld = {
  freshKv: async () => {
    await emptyKv();
    return env.PSD_CACHE;
  },
};
