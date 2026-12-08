/**
 * `postSlack`'s tests, run on Node (`slack-post.test.ts`) and in real workerd
 * (`slack-post.workerd.test.ts`): the real Effect over a fake `HttpClient` and
 * a `TestClock`, no global `fetch` stub (#3987).
 */
import { describe, expect, it } from "vitest";
import { Effect, Fiber, Layer, Logger, Redacted } from "effect";
import { TestClock } from "effect/testing";
import { postSlack } from "../slack-alert";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";
import { fakeSlack } from "../../test-helpers/fake-slack";

const WEBHOOK = Redacted.make("https://hooks.slack.test/abc");

export const slackPostScenarios = () => {
  describe("postSlack", () => {
    it("no-ops (no request) and resolves false when the webhook URL is absent", async () => {
      const slack = fakeSlack();
      const delivered = await Effect.runPromise(
        postSlack(undefined, "hi").pipe(Effect.provide(slack.layer)),
      );
      expect(delivered).toBe(false);
      expect(slack.posts).toEqual([]);
    });

    it("POSTs a JSON {text} body to the webhook and resolves true on a confirmed (ok) response", async () => {
      const slack = fakeSlack();
      const delivered = await Effect.runPromise(
        postSlack(WEBHOOK, "hello").pipe(Effect.provide(slack.layer)),
      );
      expect(delivered).toBe(true);
      expect(slack.posts).toEqual([
        { url: "https://hooks.slack.test/abc", text: "hello" },
      ]);
    });

    it("resolves false (never fails) on a non-ok response", async () => {
      const slack = fakeSlack(() => new Response("nope", { status: 500 }));
      const delivered = await Effect.runPromise(
        postSlack(WEBHOOK, "x").pipe(Effect.provide(slack.layer)),
      );
      expect(delivered).toBe(false);
    });

    it("swallows a network failure (best-effort) and resolves false", async () => {
      const slack = fakeSlack(() => {
        throw new Error("network down");
      });
      const delivered = await Effect.runPromise(
        postSlack(WEBHOOK, "x").pipe(Effect.provide(slack.layer)),
      );
      expect(delivered).toBe(false);
    });

    it("never logs the webhook URL, which is the secret", async () => {
      const logs: string[] = [];
      const capture = Logger.layer([
        Logger.make(({ message }) => {
          logs.push([message].flat().join(" "));
        }),
      ]);
      const slack = fakeSlack(() => {
        throw new Error("network down");
      });
      const bad = fakeSlack(() => new Response("", { status: 500 }));

      await Effect.runPromise(
        postSlack(WEBHOOK, "x").pipe(
          Effect.provide(Layer.merge(slack.layer, capture)),
        ),
      );
      await Effect.runPromise(
        postSlack(WEBHOOK, "x").pipe(
          Effect.provide(Layer.merge(bad.layer, capture)),
        ),
      );

      expect(logs).toHaveLength(2);
      expect(logs.join("\n")).not.toContain("hooks.slack.test");
      // The reason's tag is logged (what failed), never its message or request.
      expect(logs[0]).toContain("HttpClientError/TransportError");
    });

    it("sends no trace headers to Slack, even inside a span", async () => {
      const slack = fakeSlack();
      await Effect.runPromise(
        postSlack(WEBHOOK, "x").pipe(
          Effect.withSpan("parent"),
          Effect.provide(slack.layer),
        ),
      );
      const names = Object.keys(slack.requests[0]?.headers ?? {});
      expect(names).not.toContain("traceparent");
      expect(names).not.toContain("b3");
      expect(names).not.toContain("x-b3-traceid");
    });

    it("gives Slack 3 s: a stalled Slack cannot hang the caller", async () => {
      const http = fakeHttpClient(() => "hang");
      const program = Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(postSlack(WEBHOOK, "x"));
        yield* TestClock.adjust(2_999);
        const before = fiber.pollUnsafe();
        yield* TestClock.adjust(1);
        return { before, after: yield* Fiber.join(fiber) };
      });

      const { before, after } = await Effect.runPromise(
        program.pipe(
          Effect.provide(Layer.merge(http.layer, TestClock.layer())),
        ),
      );

      expect(before).toBeUndefined();
      expect(after).toBe(false);
    });
  });
};
