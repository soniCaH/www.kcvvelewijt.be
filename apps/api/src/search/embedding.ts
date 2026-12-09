import { Context, Effect, Layer, Schema as S } from "effect";
import { WorkerEnvService } from "../env";
import { parseErrorPaths } from "../parse-error-paths";

export class EmbeddingError extends S.TaggedError<EmbeddingError>()(
  "EmbeddingError",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
  },
) {}

export interface EmbeddingServiceInterface {
  readonly embed: (text: string) => Effect.Effect<number[], EmbeddingError>;
}

// bge-m3: multilingual (100+ languages incl. Dutch), 1024 dims, cosine
const MODEL = "@cf/baai/bge-m3";
const EXPECTED_DIMS = 1024;

const EmbeddingReply = S.Struct({ data: S.Array(S.Array(S.Number)) });
const decodeReply = S.decodeUnknownEffect(EmbeddingReply);

export class EmbeddingService extends Context.Service<
  EmbeddingService,
  EmbeddingServiceInterface
>()("@kcvv/api/EmbeddingService") {
  /** Over the Workers AI binding of the Worker. */
  static readonly layer = Layer.effect(
    EmbeddingService,
    Effect.gen(function* () {
      const env = yield* WorkerEnvService;
      const embed = Effect.fn("EmbeddingService.embed")(function* (
        text: string,
      ) {
        // Cast needed: bge-m3 isn't in the AiModels type yet
        const ai = env.AI as unknown as {
          run: (model: string, input: unknown) => Promise<unknown>;
        };
        const reply = yield* Effect.tryPromise({
          try: () => ai.run(MODEL, { text: [text] }),
          catch: (cause) =>
            new EmbeddingError({
              message: `Failed to embed text: ${String(cause)}`,
              cause,
            }),
        });
        const { data } = yield* decodeReply(reply).pipe(
          Effect.mapError(
            (error) =>
              new EmbeddingError({
                message: `Unexpected embedding reply, bad at: ${parseErrorPaths(error)}`,
              }),
          ),
        );
        const vector = data[0];
        if (vector === undefined)
          return yield* new EmbeddingError({
            message: "Empty embedding response",
          });
        if (vector.length !== EXPECTED_DIMS)
          return yield* new EmbeddingError({
            message: `Unexpected embedding shape: expected ${EXPECTED_DIMS}-dim number[], got ${vector.length}-dim number[]`,
          });
        return [...vector];
      });
      return EmbeddingService.of({ embed });
    }),
  );

  /** A fake for a test: every text embeds to a 1024-dim vector of `0.1`, as the real service guarantees, unless `embed` says otherwise. */
  static readonly layerTest = (
    overrides: Partial<EmbeddingServiceInterface> = {},
  ) =>
    Layer.succeed(
      EmbeddingService,
      EmbeddingService.of({
        embed: () =>
          Effect.succeed(Array.from({ length: EXPECTED_DIMS }, () => 0.1)),
        ...overrides,
      }),
    );
}
