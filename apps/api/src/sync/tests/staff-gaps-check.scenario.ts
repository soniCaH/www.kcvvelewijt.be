import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import {
  SanityProjectionService,
  type StaffGaps,
} from "../../sanity/projection";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { fakeSlack } from "../../test-helpers/fake-slack";
import { runStaffGapsCheck } from "../staff-gaps-check";

const WEBHOOK = "https://hooks.slack.test/abc";
const NONE: StaffGaps = {
  emptyRoles: [],
  noPhoto: [],
  coordinators: [],
  missingRoleCodes: [],
};

const run = (
  gaps: StaffGaps,
  { webhook }: { webhook?: string } = { webhook: WEBHOOK },
  slack = fakeSlack(),
) => {
  const getStaffGaps = vi.fn(() => Effect.succeed(gaps));
  const promise = Effect.runPromise(
    Effect.result(
      runStaffGapsCheck.pipe(
        Effect.provide(
          Layer.mergeAll(
            Layer.succeed(
              SanityProjectionService,
              makeSanityProjectionStub({ getStaffGaps }),
            ),
            makeTestEnvLayer({ SLACK_ALERT_WEBHOOK_URL: webhook }),
            slack.layer,
          ),
        ),
      ),
    ),
  );
  return { promise, getStaffGaps, slack };
};

export const staffGapsCheckScenarios = () => {
  describe("runStaffGapsCheck", () => {
    it("posts the message to Slack when there are gaps", async () => {
      const { promise, slack } = run({
        ...NONE,
        noPhoto: [{ id: "s1", name: "An Smet" }],
      });
      expect((await promise)._tag).toBe("Success");
      expect(slack.posts).toHaveLength(1);
      expect(slack.posts[0]?.url).toBe(WEBHOOK);
      expect(slack.posts[0]?.text).toContain("An Smet");
    });

    it("skips Slack when there is nothing to report", async () => {
      const { promise, getStaffGaps, slack } = run(NONE);
      expect((await promise)._tag).toBe("Success");
      expect(getStaffGaps).toHaveBeenCalledTimes(1);
      expect(slack.posts).toEqual([]);
    });

    it("is a no-op without SLACK_ALERT_WEBHOOK_URL (staging) — not even the read", async () => {
      const { promise, getStaffGaps, slack } = run(
        { ...NONE, noPhoto: [{ id: "s1", name: "X" }] },
        {},
      );
      expect((await promise)._tag).toBe("Success");
      expect(getStaffGaps).not.toHaveBeenCalled();
      expect(slack.posts).toEqual([]);
    });

    it("fails when Slack does not confirm delivery, so the job reports a failure", async () => {
      const { promise } = run(
        { ...NONE, noPhoto: [{ id: "s1", name: "X" }] },
        { webhook: WEBHOOK },
        fakeSlack(() => new Response("no", { status: 500 })),
      );
      expect((await promise)._tag).toBe("Failure");
    });
  });
};
