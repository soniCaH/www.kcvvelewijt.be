import { describe, it, expect } from "vitest";
import { verifySanitySignature } from "../sanity-signature";
import { TEST_SECRET, signPayload } from "../../test-helpers/webhook-signing";

const NOW = Date.UTC(2026, 11, 10, 12);
const body = '{"_id":"doc-1","_type":"article"}';

const headersWith = (signature: string) =>
  new Headers({ "sanity-webhook-signature": signature });

describe("verifySanitySignature", () => {
  it("accepts a valid signature", async () => {
    const headers = headersWith(await signPayload(body, NOW));
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      true,
    );
  });

  it("rejects a tampered body", async () => {
    const headers = headersWith(await signPayload(body, NOW));
    const tampered = '{"_id":"doc-2","_type":"article"}';
    expect(
      await verifySanitySignature(headers, tampered, TEST_SECRET, NOW),
    ).toBe(false);
  });

  it("rejects a signature made with another secret", async () => {
    const headers = headersWith(
      await signPayload(body, NOW, "some-other-secret"),
    );
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      false,
    );
  });

  it("rejects a missing signature header", async () => {
    expect(
      await verifySanitySignature(new Headers(), body, TEST_SECRET, NOW),
    ).toBe(false);
  });

  it("rejects a malformed signature header", async () => {
    const headers = headersWith("v1,notasanityheader==");
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      false,
    );
  });

  it("rejects a signature that is not base64", async () => {
    const headers = headersWith(`t=${NOW},v1=%%%`);
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      false,
    );
  });

  it("rejects an empty body", async () => {
    const headers = headersWith(await signPayload(body, NOW));
    expect(await verifySanitySignature(headers, "", TEST_SECRET, NOW)).toBe(
      false,
    );
  });

  it("rejects when the secret is unset", async () => {
    const headers = headersWith(await signPayload(body, NOW));
    expect(await verifySanitySignature(headers, body, "", NOW)).toBe(false);
  });

  it("rejects replayed requests (timestamp > 5 min old)", async () => {
    const old = NOW - 5 * 60 * 1000 - 1000;
    const headers = headersWith(await signPayload(body, old));
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      false,
    );
  });

  it("accepts a timestamp exactly 5 min old and a later one signed by a clock ahead", async () => {
    const edge = headersWith(await signPayload(body, NOW - 5 * 60 * 1000));
    expect(await verifySanitySignature(edge, body, TEST_SECRET, NOW)).toBe(
      true,
    );
    const ahead = headersWith(await signPayload(body, NOW + 1000));
    expect(await verifySanitySignature(ahead, body, TEST_SECRET, NOW)).toBe(
      true,
    );
  });

  // The format this worker used to demand. Sanity never sends it (#2323).
  it("rejects Svix-style headers", async () => {
    const headers = new Headers({
      "svix-id": "msg_abc123",
      "svix-timestamp": String(Math.floor(NOW / 1000)),
      "svix-signature": "v1,anything==",
    });
    expect(await verifySanitySignature(headers, body, TEST_SECRET, NOW)).toBe(
      false,
    );
  });
});
