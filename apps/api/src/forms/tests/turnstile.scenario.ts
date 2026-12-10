/**
 * `verifyTurnstile`'s tests, run on Node (`turnstile.test.ts`) and in real
 * workerd (`turnstile.workerd.test.ts`): the real Effect over a fake
 * `HttpClient` and a `TestClock`, no global `fetch` stub (#3985).
 */
import { describe, expect, it } from "vitest";
import { Effect, Fiber, Layer, Logger } from "effect";
import { TestClock } from "effect/testing";
import { makeTestEnvLayer, type TestEnv } from "../../test-helpers/env-layer";
import {
  fakeHttpClient,
  type FakeAnswer,
} from "../../test-helpers/fake-http-client";
import { verifyTurnstile } from "../turnstile";

type Level = "Error" | "Warn";

const withSecret = { TURNSTILE_SECRET: "s3cret" };

const run = (
  env: Partial<TestEnv>,
  answer: () => FakeAnswer | Promise<FakeAnswer> = () =>
    Response.json({ success: true }),
) => {
  const logs: { level: string; message: string }[] = [];
  const logger = Logger.layer([
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel, message: String(message) });
    }),
  ]);
  const http = fakeHttpClient(answer);
  const result = Effect.runPromise(
    verifyTurnstile("tok").pipe(
      Effect.provide(http.layer),
      Effect.provide(makeTestEnvLayer(env)),
      Effect.provide(logger),
    ),
  );
  const logged = (level: Level) => logs.filter((l) => l.level === level);
  return { result, logged, http };
};

export const turnstileScenarios = () => {
  describe("verifyTurnstile (#3464)", () => {
    it("fails closed and logs an error when the secret is missing", async () => {
      const { result, logged, http } = run({});

      expect(await result).toBe(false);
      expect(logged("Error")).toHaveLength(1);
      expect(http.calls).toEqual([]);
    });

    it("only the exact string 'true' enables the dev flag", async () => {
      const { result } = run({ ALLOW_MISSING_FORM_SECRETS: "1" });
      expect(await result).toBe(false);
    });

    it("skips with a warning when the secret is missing and the dev flag is on", async () => {
      const { result, logged, http } = run({
        ALLOW_MISSING_FORM_SECRETS: "true",
      });

      expect(await result).toBe(true);
      expect(logged("Warn")).toHaveLength(1);
      expect(logged("Error")).toHaveLength(0);
      expect(http.calls).toEqual([]);
    });

    it("passes on siteverify success: true", async () => {
      const { result, logged, http } = run(withSecret);

      expect(await result).toBe(true);
      expect(logged("Error")).toHaveLength(0);
      expect(http.calls.map(String)).toEqual([
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      ]);
      const body = http.requests[0]?.body;
      expect(
        JSON.parse(
          body?._tag === "Uint8Array"
            ? new TextDecoder().decode(body.body)
            : "",
        ),
      ).toEqual({ secret: "s3cret", response: "tok" });
    });

    it("sends no trace headers to Cloudflare, even inside a span", async () => {
      const http = fakeHttpClient(() => Response.json({ success: true }));
      await Effect.runPromise(
        verifyTurnstile("tok").pipe(
          Effect.withSpan("parent"),
          Effect.provide(http.layer),
          Effect.provide(makeTestEnvLayer(withSecret)),
        ),
      );
      const names = Object.keys(http.requests[0]?.headers ?? {});
      expect(names).not.toContain("traceparent");
      expect(names).not.toContain("b3");
    });

    it("rejects on siteverify success: false", async () => {
      const { result } = run(withSecret, () =>
        Response.json({ success: false }),
      );
      expect(await result).toBe(false);
    });

    it.each([
      ["no success field", {}],
      ["a success that is not a boolean", { success: "true" }],
    ])(
      "fails closed on a siteverify body with %s (#3876)",
      async (_l, body) => {
        const { result, logged } = run(withSecret, () => Response.json(body));

        expect(await result).toBe(false);
        expect(logged("Error")).toHaveLength(1);
      },
    );

    it("fails closed and logs an error on a non-2xx response", async () => {
      const { result, logged } = run(withSecret, () =>
        Response.json({ success: true }, { status: 503 }),
      );

      expect(await result).toBe(false);
      expect(logged("Error")).toHaveLength(1);
    });

    it("fails closed and logs an error on a non-JSON body", async () => {
      const { result, logged } = run(
        withSecret,
        () => new Response("<html>oops</html>", { status: 200 }),
      );

      expect(await result).toBe(false);
      expect(logged("Error")).toHaveLength(1);
    });

    it("fails closed and logs an error on a network error", async () => {
      const { result, logged } = run(withSecret, () => {
        throw new TypeError("fetch failed");
      });

      expect(await result).toBe(false);
      expect(logged("Error")).toHaveLength(1);
    });

    it("gives Cloudflare 5 s, then fails closed and logs an error", async () => {
      const http = fakeHttpClient(() => "hang");
      const logs: string[] = [];
      const logger = Logger.layer([
        Logger.make(({ logLevel }) => {
          logs.push(logLevel);
        }),
      ]);
      const program = Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(verifyTurnstile("tok"));
        yield* TestClock.adjust(4_999);
        const before = fiber.pollUnsafe();
        yield* TestClock.adjust(1);
        return { before, after: yield* Fiber.join(fiber) };
      });

      const { before, after } = await Effect.runPromise(
        program.pipe(
          Effect.provide(
            Layer.mergeAll(
              http.layer,
              makeTestEnvLayer(withSecret),
              logger,
              TestClock.layer(),
            ),
          ),
        ),
      );

      expect(before).toBeUndefined();
      expect(after).toBe(false);
      expect(logs).toEqual(["Error"]);
    });
  });
};
