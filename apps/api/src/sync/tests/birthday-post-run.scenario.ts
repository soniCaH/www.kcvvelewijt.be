/**
 * The daily birthday post's tests, run on Node (`birthday-post-run.test.ts`)
 * and in real workerd (`birthday-post-run.workerd.test.ts`): the real job over
 * a fake Sanity projection and a fake Slack (#3987).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import {
  SanityProjectionService,
  type BirthdayPerson,
} from "../../sanity/projection";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { fakeSlack } from "../../test-helpers/fake-slack";
import { runBirthdayPost } from "../birthday-post";

const WEBHOOK = "https://hooks.slack.test/abc";
const person = (
  name: string,
  birthDate: string,
  label: string | null = "U15",
): BirthdayPerson => ({ name, birthDate, label });

export const birthdayPostRunScenarios = () => {
  describe("runBirthdayPost", () => {
    const run = (
      webhook: string | undefined,
      now: string,
      slack = fakeSlack(),
    ) => {
      const getBirthdayPeople = vi.fn(() =>
        Effect.succeed([person("An Smet", "2012-10-22", "U15")]),
      );
      const promise = Effect.runPromise(
        Effect.result(
          runBirthdayPost(new Date(now)).pipe(
            Effect.provide(
              Layer.mergeAll(
                Layer.succeed(
                  SanityProjectionService,
                  makeSanityProjectionStub({ getBirthdayPeople }),
                ),
                makeTestEnvLayer({ SLACK_BIRTHDAY_WEBHOOK_URL: webhook }),
                slack.layer,
              ),
            ),
          ),
        ),
      );
      return { promise, getBirthdayPeople, slack };
    };

    it("posts the birthday message to Slack", async () => {
      const { promise, slack } = run(WEBHOOK, "2026-10-22T07:00:00Z");
      expect((await promise)._tag).toBe("Success");
      expect(slack.posts).toHaveLength(1);
      expect(slack.posts[0]?.url).toBe(WEBHOOK);
      expect(slack.posts[0]?.text).toContain("An Smet");
    });

    it("is a no-op without the secret — no read, no POST", async () => {
      const { promise, getBirthdayPeople, slack } = run(
        undefined,
        "2026-10-22T07:00:00Z",
      );
      expect((await promise)._tag).toBe("Success");
      expect(getBirthdayPeople).not.toHaveBeenCalled();
      expect(slack.posts).toEqual([]);
    });

    it("posts nothing on an empty day", async () => {
      const { promise, slack } = run(WEBHOOK, "2026-10-21T07:00:00Z");
      expect((await promise)._tag).toBe("Success");
      expect(slack.posts).toEqual([]);
    });

    it("fails when Slack does not confirm", async () => {
      const { promise } = run(
        WEBHOOK,
        "2026-10-22T07:00:00Z",
        fakeSlack(() => new Response("no", { status: 500 })),
      );
      expect((await promise)._tag).toBe("Failure");
    });
  });
};
