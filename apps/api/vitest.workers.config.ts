import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineProject } from "vitest/config";

/**
 * The "workers" project — runtime semantics that only a real workerd can
 * prove, per the test-layer split rule in apps/api/README.md: cache
 * read/write, TTL/expiry, and single-flight coordination through the actual
 * PSD_CACHE (KV) and PSD_GATE (Durable Object) bindings, via Miniflare
 * (see wrangler.workerd-test.jsonc — a minimal, test-only Worker config,
 * never the real wrangler.toml).
 *
 * Only `*.workerd.test.ts` files land here. A scenario file (`*.scenario.ts`)
 * runs on both projects: its Node test gives memory fakes. In workerd, the PSD
 * service scenarios use the real KV binding (#3980); the ranking and
 * matches scenarios keep the memory KV (#3979, #3982), and the client and
 * Sanity scenarios use no KV (#3979, #3986). Everything else stays on the "node"
 * project (vitest.node.config.ts).
 */
export default defineProject({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.workerd-test.jsonc" },
    }),
  ],
  test: {
    name: "workers",
    include: ["src/**/*.workerd.test.ts"],
  },
});
