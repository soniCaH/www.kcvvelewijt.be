/**
 * #3468: the AI answer has a daily cap and a token ceiling. Workers AI is
 * stubbed; the counter runs on the real KvCacheService.layer over an in-memory
 * KV, and the day comes from a `TestClock` (#3984).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer, Logger } from "effect";
import { TestClock } from "effect/testing";
import { AiAnswerService } from "../ai-answer";
import { KvCacheService, memoryNamespace } from "../../cache/kv-cache";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOON = Date.parse("2026-10-19T12:00:00.000Z");
const TODAY = "2026-10-19";
const counterKey = (day: string) => `ai:answers:${day}`;

const setup = (
  cap: string | undefined,
  answersToday?: number,
  reply = "Een antwoord.",
) => {
  const store = new Map<string, string>();
  if (answersToday !== undefined)
    store.set(counterKey(TODAY), String(answersToday));
  const run = vi.fn(async () => ({ response: reply }));
  const errors: string[] = [];
  const layer = AiAnswerService.layer.pipe(
    Layer.provideMerge(KvCacheService.layer),
    Layer.provideMerge(
      makeTestEnvLayer({
        PSD_CACHE: memoryNamespace(store),
        AI: { run } as unknown as Ai,
        AI_ANSWER_DAILY_CAP: cap,
      }),
    ),
    Layer.provideMerge(
      Logger.layer([
        Logger.make(({ logLevel, message }) => {
          if (logLevel === "Error") errors.push(String(message));
        }),
      ]),
    ),
    Layer.provideMerge(TestClock.layer()),
  );
  /** Runs `program` at noon of `TODAY`. */
  const at = <A, E>(
    program: (ai: typeof AiAnswerService.Service) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        yield* TestClock.setTime(NOON);
        return yield* program(yield* AiAnswerService);
      }).pipe(Effect.provide(layer)),
    );
  const answer = () =>
    at((ai) => ai.generateAnswer("waar is de kantine?", "1. Kantine: uitleg"));
  const guess = (ages = ["U8", "U9", "U10"]) =>
    at((ai) => ai.guessTeam("mijn zoon speelt bij de pupillen", ages));
  return { at, answer, guess, run, store, errors };
};

describe("AiAnswerService.layer (#3468)", () => {
  it("passes max_tokens: 256 to the model", async () => {
    const { answer, run } = setup("2000");
    await answer();
    expect(run).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ max_tokens: 256 }),
    );
  });

  it("counts each successful answer under ai:answers:{UTC day}", async () => {
    const { answer, store } = setup("2000", 4);
    expect(await answer()).toBe("Een antwoord.");
    expect(store.get(counterKey(TODAY))).toBe("5");
  });

  it("starts a new counter when the UTC day turns", async () => {
    const { at, store } = setup("2000", 4);
    await at((ai) =>
      Effect.gen(function* () {
        yield* ai.generateAnswer("waar is de kantine?", "1. Kantine: uitleg");
        yield* TestClock.adjust(DAY_MS);
        yield* ai.generateAnswer("waar is de kantine?", "1. Kantine: uitleg");
      }),
    );
    expect(store.get(counterKey(TODAY))).toBe("5");
    expect(store.get(counterKey("2026-10-20"))).toBe("1");
  });

  it("at the cap, returns no answer and makes no LLM call", async () => {
    const { answer, run } = setup("2000", 2000);
    expect(await answer()).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("at the cap, logs one error per day, not one per search", async () => {
    const { answer, errors } = setup("2000", 2000);
    await answer();
    await answer();
    expect(errors.filter((e) => e.includes("daily cap"))).toHaveLength(1);
  });
});

describe("AiAnswerService.guessTeam (#3559)", () => {
  it("returns the age the model picked from the list", async () => {
    const { guess } = setup("2000", 0, "U9");
    expect(await guess()).toBe("U9");
  });

  it("tolerates case, quotes and a trailing full stop", async () => {
    const { guess } = setup("2000", 0, ' "u9." ');
    expect(await guess()).toBe("U9");
  });

  it.each(["U12", "none", "Ik denk U9", "U9 of U10"])(
    "turns %j (not one allowed age) into null",
    async (reply) => {
      const { guess } = setup("2000", 0, reply);
      expect(await guess()).toBeNull();
    },
  );

  it("sends only the allowed ages and a tiny token ceiling", async () => {
    const { guess, run } = setup("2000", 0, "U9");
    await guess(["U8", "U9"]);
    expect(run).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        max_tokens: 8,
        messages: expect.arrayContaining([
          expect.objectContaining({
            content: expect.stringContaining("U8, U9"),
          }),
        ]),
      }),
    );
  });

  it("counts against the shared daily answer counter", async () => {
    const { guess, store } = setup("2000", 4, "none");
    await guess();
    expect(store.get(counterKey(TODAY))).toBe("5");
  });

  it("at the cap, returns undefined (not asked) and makes no AI call", async () => {
    const { guess, run } = setup("2000", 2000, "U9");
    expect(await guess()).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("on an AI error, returns undefined (not asked)", async () => {
    const { guess, run } = setup("2000", 0);
    run.mockRejectedValueOnce(new Error("workers ai down"));
    expect(await guess()).toBeUndefined();
  });
});
