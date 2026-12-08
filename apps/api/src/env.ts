import { ConfigProvider, Context, Layer } from "effect";
import { workerConfigProvider } from "./config";

/**
 * The Worker's bindings: objects, not strings. Every string var and secret is
 * decoded in `config.ts`, never read off `env`.
 */
export interface WorkerEnv {
  readonly PSD_CACHE: KVNamespace;
  readonly AI: Ai; // Workers AI binding
  readonly SEARCH_INDEX: VectorizeIndex; // Vectorize vector store
  readonly SEARCH_IP_LIMITER: RateLimit; // [[ratelimits]] 10/60 s per visitor, key `ip:{x-kcvv-client-ip}` — runs before the search cache (#3468)
  readonly SEARCH_GLOBAL_LIMITER: RateLimit; // [[ratelimits]] 120/60 s, key `global` — runs on a search cache miss only (#3468)
  readonly PSD_GATE: DurableObjectNamespace; // global PSD rate-limit + single-flight gate (see psd/gate.ts)
}

/**
 * The Worker's bindings as a value in context. It is meant for adapters (the
 * layers that wrap a binding), which read it (#3940); `handlers/search.ts` and
 * `handlers/related.ts` still read it until #3984 ports them.
 * `layer(env)` also installs the config provider that `config.ts` reads from,
 * so an entry point merges it in with `Layer.provideMerge` (#3943 rule 9).
 */
export class WorkerEnvService extends Context.Service<
  WorkerEnvService,
  WorkerEnv
>()("@kcvv/api/WorkerEnvService") {
  /** The bindings as `WorkerEnvService`, and the string vars as the config provider. */
  static readonly layer = (env: WorkerEnv) =>
    Layer.merge(
      Layer.succeed(WorkerEnvService, env),
      ConfigProvider.layer(workerConfigProvider(env)),
    );
}
