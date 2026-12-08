/**
 * KCVV API — Cloudflare Worker BFF, the entry point (the `main` module).
 *
 * Cloudflare reads every named export of this module as an entrypoint or a
 * Durable Object class, so it exports exactly two things: the default handler
 * and `PsdGate` (bound in wrangler.toml [[durable_objects]]). The Worker is
 * composed in `worker.ts`.
 */
import { makeWorker, productionEdges } from "./worker";

export { PsdGate } from "./psd/gate-do";

export default makeWorker(productionEdges);
