import { describe, it, expect, vi, afterEach } from "vitest";
import { Data, Effect } from "effect";
import { notFound, redirect } from "next/navigation";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { SanityReadError } from "@/lib/sanity/sanity-service";
import { runPromise } from "../runtime";

const { DYNAMIC_BAILOUT, connection } = vi.hoisted(() => {
  const DYNAMIC_BAILOUT = new Error("connection() bailout");
  return {
    DYNAMIC_BAILOUT,
    connection: vi.fn(async () => {
      throw DYNAMIC_BAILOUT;
    }),
  };
});
vi.mock("next/server", () => ({ connection }));

/**
 * #3034 root cause (Effect 3): `Effect.runPromise` (and `ManagedRuntime.runPromise`,
 * which `runPromise` here wraps) never rejected with the error a defect threw
 * — it rejected with a brand-new `FiberFailureImpl` that copied only
 * `message`/`name`/`stack` from the underlying `Cause`. `notFound()`'s thrown
 * sentinel carries its HTTP status on a non-standard `.digest` property
 * (`next/dist/client/components/http-access-fallback` reads it via
 * `isHTTPAccessFallbackError`), which `FiberFailureImpl` dropped on the floor.
 *
 * Every `Effect.catchTag("HttpNotFound", () => Effect.sync(() => notFound()))`
 * call site (`wedstrijd/[matchId]/page.tsx`, `ploegen/[slug]/wedstrijden/page.tsx`)
 * routes through this exact `runPromise`. Its rejection must be `notFound()`'s
 * own error, digest intact: Next's `app-render.tsx` catch recognises it as
 * `NEXT_HTTP_ERROR_FALLBACK`, where anything else falls through to
 * `res.statusCode = 500` — a real 500 for a route that should 404.
 *
 * Effect 4 rejects with the squashed cause itself (the first typed error, else
 * the first defect), so a rejection is the very value that was thrown or
 * failed: these tests pin that, and that `runPromise` still hands Next's own
 * sentinels to `unstable_rethrow`.
 */
describe("runPromise", () => {
  it("preserves notFound()'s digest through an Effect.sync throw (#3034)", async () => {
    const effect = Effect.fail({ _tag: "HttpNotFound" as const }).pipe(
      Effect.catchTag("HttpNotFound", () => Effect.sync(() => notFound())),
    );

    const rejection = await runPromise(effect).then(
      () => {
        throw new Error("expected runPromise to reject");
      },
      (error: unknown) => error,
    );

    // Next's own sentinel, digest intact, is what must reach
    // `app-render.tsx`'s catch.
    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });

  it("preserves redirect()'s digest the same way (only notFound()/redirect() are pinned here — see runtime.ts's docblock)", async () => {
    const effect = Effect.fail({ _tag: "HttpNotFound" as const }).pipe(
      Effect.catchTag("HttpNotFound", () =>
        Effect.sync(() => redirect("/ploegen")),
      ),
    );

    const rejection = await runPromise(effect).then(
      () => {
        throw new Error("expected runPromise to reject");
      },
      (error: unknown) => error,
    );

    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;/),
    });
  });

  // Data.TaggedError, not a plain object: every real defect in this app
  // (SanityReadError, HttpClientError.RequestError) is an `Error` subclass,
  // so `unstable_rethrow`'s `error instanceof Error && 'cause' in error`
  // branch is what actually runs against a real failure. A plain
  // `{ _tag: ... }` object fails that `instanceof Error` check immediately
  // and never reaches the cause-walk this suite (and runtime.ts's docblock)
  // is about — review finding 3 on #3034.
  class GenuineFailureWithCause extends Data.TaggedError(
    "GenuineFailureWithCause",
  )<{ readonly cause: unknown }> {}

  it("rejects a genuine (non-control-flow) failure with that failure itself, unchanged — even one shaped like SanityReadError (an Error subclass with its own .cause)", async () => {
    const failure = new GenuineFailureWithCause({
      cause: new Error("Sanity is unreachable"),
    });
    const effect = Effect.fail(failure).pipe(Effect.orDie);

    const rejection = await runPromise(effect).then(
      () => {
        throw new Error("expected runPromise to reject");
      },
      (error: unknown) => error,
    );

    // Existing classification helpers (`isPermanentBffFailure`, this file's
    // sibling test suites) read the rejection's own `_tag` — a real bug must
    // keep surfacing as itself so those keep working and the route's error
    // boundary (500) still fires for a genuine failure. The cause chain
    // *was* walked (this error shape guarantees it) — it simply never
    // bottomed out on one of Next's own signals, so nothing was rethrown.
    expect(rejection).toBe(failure);
  });

  it("reclassifies a genuine error that WRAPS a notFound() sentinel as its own .cause — unstable_rethrow's documented cause-walk, not narrowed here (#3034 review findings 1/2)", async () => {
    const sentinel: unknown = (() => {
      try {
        return notFound();
      } catch (error) {
        return error;
      }
    })();

    // Shaped like `SanityReadError` (`lib/sanity/sanity-service.ts`): a genuine
    // failure whose `.cause` happens to be one of Next's own sentinels.
    // Nothing in this repo constructs this deliberately today — this pins
    // `unstable_rethrow`'s actual behaviour so a future change that DID
    // start nesting a sentinel this way would not go unnoticed.
    class WrappingFailure extends Data.TaggedError("WrappingFailure")<{
      readonly cause: unknown;
    }> {}

    const effect = Effect.fail(new WrappingFailure({ cause: sentinel })).pipe(
      Effect.orDie,
    );

    const rejection = await runPromise(effect).then(
      () => {
        throw new Error("expected runPromise to reject");
      },
      (error: unknown) => error,
    );

    // The outer `WrappingFailure` is discarded entirely — the sentinel
    // buried in its `.cause` is what actually gets re-thrown.
    expect(rejection).toBe(sentinel);
    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });
});

/**
 * #3135, flake class H: a prerendered page's content read hit a Sanity 503
 * during `next build` and killed the whole build. At build, a Sanity read
 * defect that reaches `runPromise` calls `connection()` instead, so Next
 * leaves that one page out and serves it on demand until the next deploy.
 */
describe("runPromise during `next build`", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    connection.mockClear();
  });

  const sanityFailure = new SanityReadError({ cause: new Error("HTTP 503") });
  const sanityDown = Effect.fail(sanityFailure).pipe(Effect.orDie);

  const rejectionOf = (effect: Effect.Effect<unknown>) =>
    runPromise(effect).then(
      () => {
        throw new Error("expected runPromise to reject");
      },
      (error: unknown) => error,
    );

  it("turns a Sanity read defect into Next's on-demand bailout", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    expect(await rejectionOf(sanityDown)).toBe(DYNAMIC_BAILOUT);
    expect(connection).toHaveBeenCalledOnce();
  });

  it("leaves a permanent Sanity failure alone — an invalid GROQ query still fails the build", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    const failure = new SanityReadError({
      cause: Object.assign(new Error("HTTP 400"), { statusCode: 400 }),
    });
    const invalidQuery = Effect.fail(failure).pipe(Effect.orDie);
    expect(await rejectionOf(invalidQuery)).toBe(failure);
    expect(connection).not.toHaveBeenCalled();
  });

  it("leaves a code defect alone — a red build still means the code is wrong", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    const defect = new TypeError("x is undefined");
    expect(await rejectionOf(Effect.die(defect))).toBe(defect);
    expect(connection).not.toHaveBeenCalled();
  });

  it("leaves a Sanity read defect alone outside the build", async () => {
    vi.stubEnv("NEXT_PHASE", "");
    expect(await rejectionOf(sanityDown)).toBe(sanityFailure);
    expect(connection).not.toHaveBeenCalled();
  });
});
