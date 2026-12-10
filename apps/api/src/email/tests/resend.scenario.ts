/**
 * `EmailTransportService`'s tests, run on Node (`resend.test.ts`) and in real
 * workerd (`resend.workerd.test.ts`): the real service over a fake
 * `HttpClient` and a `TestClock`, no global `fetch` stub (#3985).
 */
import { describe, expect, it } from "vitest";
import {
  Cause,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  Option,
  Schema as S,
} from "effect";
import { TestClock } from "effect/testing";
import type { HttpClientRequest } from "effect/http";
import { makeTestEnvLayer, type TestEnv } from "../../test-helpers/env-layer";
import {
  fakeHttpClient,
  type FakeAnswer,
} from "../../test-helpers/fake-http-client";
import {
  EmailDeliveryError,
  EmailTransportService,
  type EmailMessage,
} from "../resend";

const message: EmailMessage = {
  to: "jan@example.com",
  subject: "Welkom",
  html: "<p>Hallo</p>",
  text: "Hallo",
  replyTo: "info@kcvvelewijt.be",
};

const withKey = { RESEND_API_KEY: "re_test" };

const ResendBody = S.fromJsonString(
  S.Struct({
    to: S.Array(S.String),
    subject: S.String,
    html: S.String,
    text: S.String,
    reply_to: S.optional(S.String),
  }),
);

const bodyOf = (request: HttpClientRequest.HttpClientRequest) =>
  S.decodeUnknownSync(ResendBody)(
    request.body._tag === "Uint8Array"
      ? new TextDecoder().decode(request.body.body)
      : "",
  );

/** Dispatches `msg` through the real service; `answer` is Resend's reply. */
const dispatch = (
  env: Partial<TestEnv>,
  answer: () => FakeAnswer | Promise<FakeAnswer> = () =>
    Response.json({ id: "1" }),
  msg: EmailMessage = message,
) => {
  const logs: { level: string; message: string }[] = [];
  const logger = Logger.layer([
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel, message: String(message) });
    }),
  ]);
  const http = fakeHttpClient(answer);
  const exit = Effect.runPromiseExit(
    Effect.flatMap(EmailTransportService, (t) => t.dispatchEmail(msg)).pipe(
      Effect.provide(
        EmailTransportService.layerWithoutDependencies.pipe(
          Layer.provide(http.layer),
        ),
      ),
      Effect.provide(makeTestEnvLayer(env)),
      Effect.provide(logger),
    ),
  );
  return { exit, logs, http };
};

const failure = (exit: Exit.Exit<void, EmailDeliveryError>) => {
  expect(exit._tag).toBe("Failure");
  const error = exit._tag === "Failure" ? Cause.squash(exit.cause) : null;
  return `${(error as { _tag?: string })._tag}: ${(error as Error).message}`;
};

export const resendScenarios = () => {
  describe("EmailTransportService.dispatchEmail (#3464)", () => {
    it("fails with EmailDeliveryError and logs an error when the key is missing", async () => {
      const { exit, logs, http } = dispatch({});

      expect(failure(await exit)).toContain("EmailDeliveryError");
      expect(logs.filter((l) => l.level === "Error")).toHaveLength(1);
      expect(http.calls).toEqual([]);
    });

    it("only the exact string 'true' enables the dev flag", async () => {
      const { exit } = dispatch({ ALLOW_MISSING_FORM_SECRETS: "yes" });
      expect(failure(await exit)).toContain("EmailDeliveryError");
    });

    it("no-ops with a warning when the key is missing and the dev flag is on", async () => {
      const { exit, logs, http } = dispatch({
        ALLOW_MISSING_FORM_SECRETS: "true",
      });

      expect((await exit)._tag).toBe("Success");
      expect(logs.map((l) => l.level)).toEqual(["Warn"]);
      expect(http.calls).toEqual([]);
    });

    it("posts the message to Resend and succeeds on 2xx", async () => {
      const { exit, http } = dispatch(withKey);

      expect((await exit)._tag).toBe("Success");
      expect(http.calls.map(String)).toEqual(["https://api.resend.com/emails"]);
      const [request] = http.requests;
      expect(request?.method).toBe("POST");
      expect(request?.headers).toMatchObject({
        authorization: "Bearer re_test",
      });
      expect(bodyOf(request!)).toMatchObject({
        to: ["jan@example.com"],
        subject: "Welkom",
        html: "<p>Hallo</p>",
        text: "Hallo",
        reply_to: "info@kcvvelewijt.be",
      });
    });

    it("sends an Idempotency-Key header only when the message has one (#3812)", async () => {
      const keyed = dispatch(withKey, undefined, {
        ...message,
        idempotencyKey: "darts-paid-abc",
      });
      const plain = dispatch(withKey);
      await keyed.exit;
      await plain.exit;

      expect(keyed.http.requests[0]?.headers).toMatchObject({
        "idempotency-key": "darts-paid-abc",
      });
      expect(plain.http.requests[0]?.headers).not.toHaveProperty(
        "idempotency-key",
      );
    });

    it("sends no trace headers to Resend, even inside a span", async () => {
      const http = fakeHttpClient(() => Response.json({ id: "1" }));
      await Effect.runPromise(
        Effect.flatMap(EmailTransportService, (t) =>
          t.dispatchEmail(message),
        ).pipe(
          Effect.withSpan("parent"),
          Effect.provide(
            EmailTransportService.layerWithoutDependencies.pipe(
              Layer.provide(http.layer),
            ),
          ),
          Effect.provide(makeTestEnvLayer(withKey)),
        ),
      );
      const names = Object.keys(http.requests[0]?.headers ?? {});
      expect(names).not.toContain("traceparent");
      expect(names).not.toContain("b3");
    });

    it("succeeds on a 2xx whose body never arrives, and releases the response", async () => {
      const http = fakeHttpClient(
        () => new Response(new ReadableStream(), { status: 200 }),
      );
      const program = Effect.gen(function* () {
        const transport = yield* EmailTransportService;
        const fiber = yield* Effect.forkChild(transport.dispatchEmail(message));
        yield* TestClock.adjust(8_000);
        return yield* Effect.exit(Fiber.join(fiber));
      });

      const exit = await Effect.runPromise(
        program.pipe(
          Effect.provide(
            EmailTransportService.layerWithoutDependencies.pipe(
              Layer.provide(http.layer),
            ),
          ),
          Effect.provide(makeTestEnvLayer(withKey)),
          Effect.provide(TestClock.layer()),
        ),
      );

      expect(exit._tag).toBe("Success");
      // The request is scoped to the dispatch: its signal is aborted once it returns.
      expect(http.signals.map((signal) => signal.aborted)).toEqual([true]);
    });

    it("reports the status of an error answer whose body never ends", async () => {
      const http = fakeHttpClient(
        () => new Response(new ReadableStream(), { status: 422 }),
      );
      const program = Effect.gen(function* () {
        const transport = yield* EmailTransportService;
        const fiber = yield* Effect.forkChild(transport.dispatchEmail(message));
        yield* TestClock.adjust(8_000);
        return yield* Effect.exit(Fiber.join(fiber));
      });

      const exit = await Effect.runPromise(
        program.pipe(
          Effect.provide(
            EmailTransportService.layerWithoutDependencies.pipe(
              Layer.provide(http.layer),
            ),
          ),
          Effect.provide(makeTestEnvLayer(withKey)),
          Effect.provide(TestClock.layer()),
        ),
      );

      expect(failure(exit)).toContain("Resend responded 422");
      const error = Cause.findErrorOption(
        (exit as Exit.Failure<void, EmailDeliveryError>).cause,
      );
      expect(Option.getOrThrow(error).resend).toEqual({
        status: 422,
        code: undefined,
      });
    });

    it("carries Resend's status and error name on a non-2xx response", async () => {
      const { exit } = dispatch(
        withKey,
        () =>
          new Response(JSON.stringify({ name: "invalid_idempotent_request" }), {
            status: 409,
          }),
      );

      const result = await exit;
      expect(result._tag).toBe("Failure");
      const error = Cause.findErrorOption(
        (result as Exit.Failure<void, EmailDeliveryError>).cause,
      );
      expect(Option.getOrThrow(error).resend).toEqual({
        status: 409,
        code: "invalid_idempotent_request",
      });
    });

    it("fails with EmailDeliveryError on a non-2xx response", async () => {
      const { exit } = dispatch(
        withKey,
        () => new Response("bad key", { status: 401 }),
      );

      const text = failure(await exit);
      expect(text).toContain("EmailDeliveryError");
      expect(text).toContain("401");
    });

    it("fails with EmailDeliveryError on a network error", async () => {
      const { exit } = dispatch(withKey, () => {
        throw new TypeError("fetch failed");
      });

      expect(failure(await exit)).toContain("EmailDeliveryError");
    });

    it("gives Resend 6 s to answer: a stalled Resend cannot hang the caller", async () => {
      const http = fakeHttpClient(() => "hang");
      const program = Effect.gen(function* () {
        const transport = yield* EmailTransportService;
        const fiber = yield* Effect.forkChild(transport.dispatchEmail(message));
        yield* TestClock.adjust(5_999);
        const before = fiber.pollUnsafe();
        yield* TestClock.adjust(1);
        return { before, after: yield* Effect.exit(Fiber.join(fiber)) };
      });

      const { before, after } = await Effect.runPromise(
        program.pipe(
          Effect.provide(
            EmailTransportService.layerWithoutDependencies.pipe(
              Layer.provide(http.layer),
            ),
          ),
          Effect.provide(makeTestEnvLayer(withKey)),
          Effect.provide(TestClock.layer()),
        ),
      );

      expect(before).toBeUndefined();
      expect(failure(after)).toContain("EmailDeliveryError");
    });
  });
};
