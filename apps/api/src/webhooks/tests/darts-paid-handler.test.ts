import { beforeEach, describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { handleDartsPaidWebhook } from "../darts-paid-handler";
import { SanityClientService } from "../../sanity/client";
import {
  EmailDeliveryError,
  EmailTransportService,
  type EmailMessage,
} from "../../email/resend";
import { WorkerEnvService, type WorkerEnv } from "../../env";
import { makeTestEnv } from "../../test-helpers/env-layer";
import { clockAt } from "../../test-helpers/test-clock";
import { TEST_SECRET, signPayload } from "../../test-helpers/webhook-signing";

// The instant every request is signed at and the handler reads.
const NOW = Date.UTC(2026, 11, 10, 12);

const mockFetch = vi.fn();
const mockGetDocument = vi.fn();
const mockCommit = vi.fn();
const mockTransactionPatch = vi.fn();
// A chainable transaction builder over the commit spy.
const transactionBuilder = {
  patch: (id: string, ops: unknown) => (
    mockTransactionPatch(id, ops),
    transactionBuilder
  ),
  commit: () => mockCommit(),
};
const sanity = SanityClientService.layerTest({
  fetch: mockFetch,
  getDocument: mockGetDocument,
  transaction: (() => transactionBuilder) as never,
});

const env = makeTestEnv({ SANITY_WEBHOOK_SECRET: TEST_SECRET });

const paidDoc = {
  _id: "abc123",
  teamName: "De Pijlenjagers",
  captainName: "Jan Peeters",
  captainEmail: "jan@example.com",
  paid: true,
  waitlist: false,
  paidMailSentAt: null,
};

const dispatch = vi.fn<(m: EmailMessage) => void>();
const mail: { fails: EmailDeliveryError | false } = { fails: false };
const layer = EmailTransportService.layerTest((m: EmailMessage) =>
  mail.fails ? Effect.fail(mail.fails) : Effect.sync(() => dispatch(m)),
);

/** The handler as the Worker's entry runs it: the services come with the call. */
const handle = (request: Request, env: WorkerEnv) =>
  Effect.runPromise(
    handleDartsPaidWebhook(request).pipe(
      Effect.provide(
        Layer.mergeAll(layer, sanity, WorkerEnvService.layer(env)),
      ),
      Effect.provide(clockAt(NOW)),
    ),
  );

const call = async (
  payload: object = { _id: "abc123", _type: "dartsSignup", _rev: "rev1" },
  opts: { badSignature?: boolean; operation?: string } = {},
) => {
  const body = JSON.stringify(payload);
  const signature = opts.badSignature
    ? `t=${NOW},v1=nope`
    : await signPayload(body, NOW);
  return handle(
    new Request("https://kcvv-api.workers.dev/webhooks/darts-paid", {
      method: "POST",
      headers: {
        "sanity-webhook-signature": signature,
        ...(opts.operation ? { "sanity-operation": opts.operation } : {}),
      },
      body,
    }),
    env,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  mail.fails = false;
  mockGetDocument.mockResolvedValue(undefined);
  mockFetch.mockResolvedValue(paidDoc);
  mockCommit.mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("handleDartsPaidWebhook", () => {
  it.each([undefined, ""])(
    "answers 401 and logs the var by name when SANITY_WEBHOOK_SECRET is %j, before any read or mail",
    async (secret) => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      const body = JSON.stringify({ _id: "abc123", _type: "dartsSignup" });

      const res = await handle(
        new Request("https://kcvv-api.workers.dev/webhooks/darts-paid", {
          method: "POST",
          headers: { "sanity-webhook-signature": await signPayload(body, NOW) },
          body,
        }),
        makeTestEnv({ SANITY_WEBHOOK_SECRET: secret }),
      );

      expect(res.status).toBe(401);
      expect(log.mock.calls.flat().join(" ")).toContain(
        "SANITY_WEBHOOK_SECRET",
      );
      expect(mockFetch).not.toHaveBeenCalled();
      expect(dispatch).not.toHaveBeenCalled();
      log.mockRestore();
    },
  );

  it("answers 500 internal when the Sanity client cannot be configured, never throws", async () => {
    const noProject = makeTestEnv({
      SANITY_WEBHOOK_SECRET: TEST_SECRET,
      SANITY_PROJECT_ID: undefined,
    });
    const body = JSON.stringify({ _id: "abc123", _type: "dartsSignup" });

    const res = await Effect.runPromise(
      handleDartsPaidWebhook(
        new Request("https://kcvv-api.workers.dev/webhooks/darts-paid", {
          method: "POST",
          headers: { "sanity-webhook-signature": await signPayload(body, NOW) },
          body,
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            layer,
            SanityClientService.layer.pipe(
              Layer.provide(WorkerEnvService.layer(noProject)),
            ),
            WorkerEnvService.layer(noProject),
          ),
        ),
        Effect.provide(clockAt(NOW)),
      ),
    );

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, code: "internal" });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("sends mail 2 to the captain when Betaald is on and no mail went out yet", async () => {
    const res = await call();

    expect(await res.json()).toEqual({ ok: true, action: "sent" });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]![0]).toMatchObject({
      to: "jan@example.com",
      subject: "EK Darts: De Pijlenjagers is er zeker bij",
    });
  });

  it("sends the mail with an idempotency key, so a retried delivery cannot mail twice", async () => {
    await call();

    expect(dispatch.mock.calls[0]![0].idempotencyKey).toBe("darts-paid-abc123");
  });

  it("records the send on the published document after the mail went out", async () => {
    await call();

    expect(mockTransactionPatch).toHaveBeenCalledTimes(1);
    expect(mockTransactionPatch).toHaveBeenCalledWith("abc123", {
      setIfMissing: {
        paidMailSentAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    });
  });

  it("records it on an existing draft in the same transaction, so publishing the draft later keeps it", async () => {
    mockGetDocument.mockResolvedValue({ _id: "drafts.abc123" });

    await call();

    expect(mockGetDocument).toHaveBeenCalledWith("drafts.abc123");
    expect(mockTransactionPatch.mock.calls.map(([id]) => id)).toEqual([
      "abc123",
      "drafts.abc123",
    ]);
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the mail already went out", async () => {
    mockFetch.mockResolvedValue({
      ...paidDoc,
      paidMailSentAt: "2026-11-21T10:00:00Z",
    });

    const res = await call();

    expect(await res.json()).toEqual({
      ok: true,
      action: "skipped_not_applicable",
    });
    expect(dispatch).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it("sends nothing while Betaald is off", async () => {
    mockFetch.mockResolvedValue({ ...paidDoc, paid: false });
    await call();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("sends nothing for a team on the wachtlijst", async () => {
    mockFetch.mockResolvedValue({ ...paidDoc, waitlist: true });
    await call();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("answers 500 and records nothing when the mail fails, so Sanity retries", async () => {
    mail.fails = new EmailDeliveryError({ message: "Resend down" });

    const res = await call();

    expect(res.status).toBe(500);
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it("answers 500 when only the record write fails, and the retry sends under the same key and records", async () => {
    mockCommit.mockRejectedValueOnce(new Error("sanity down"));

    const first = await call();
    const retry = await call();

    expect(first.status).toBe(500);
    expect(await retry.json()).toEqual({ ok: true, action: "sent" });
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls.map(([m]) => m.idempotencyKey)).toEqual([
      "darts-paid-abc123",
      "darts-paid-abc123",
    ]);
    expect(mockCommit).toHaveBeenCalledTimes(2);
  });

  it("treats Resend's idempotency conflict as already sent and records it", async () => {
    mail.fails = new EmailDeliveryError({
      message: "conflict",
      resend: {
        status: 409,
        code: "invalid_idempotent_request",
      },
    });

    const res = await call();

    expect(await res.json()).toEqual({ ok: true, action: "sent" });
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });

  it("still fails on a Resend 409 that is not an idempotency conflict", async () => {
    mail.fails = new EmailDeliveryError({
      message: "busy",
      resend: {
        status: 409,
        code: "concurrent_idempotent_requests",
      },
    });

    const res = await call();

    expect(res.status).toBe(500);
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it("skips a document that is gone (a draft id reads as null)", async () => {
    mockFetch.mockResolvedValue(null);
    const res = await call();
    expect(await res.json()).toEqual({ ok: true, action: "skipped_not_found" });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("sends no mail for a document with an invalid captainEmail, and logs its id (#3876)", async () => {
    mockFetch.mockResolvedValue({ ...paidDoc, captainEmail: "not-an-email" });

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      action: "skipped_invalid_doc",
    });
    expect(dispatch).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
    const logged = vi.mocked(console.error).mock.calls.join(" ");
    expect(logged).toContain("abc123");
    expect(logged).toContain("captainEmail");
    expect(logged).not.toContain("not-an-email");
    expect(logged).not.toContain(paidDoc.captainName);
  });

  it("skips another document type and a delete without reading Sanity", async () => {
    await call({ _id: "x", _type: "article" });
    await call(undefined, { operation: "delete" });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("answers 401 to an unsigned or wrongly signed request", async () => {
    const res = await call(undefined, { badSignature: true });
    expect(res.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("answers 400 to a body that is not a document", async () => {
    const res = await call({ nope: true });
    expect(res.status).toBe(400);
  });
});
