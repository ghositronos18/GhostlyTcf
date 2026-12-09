import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  createGuestToken,
  guestTokenHash,
  signGuestCookieToken,
  verifySignedGuestCookie,
} from "@/lib/guest/cookie";

describe("guest HMAC cookie", () => {
  const previous = process.env.GUEST_TOKEN_SECRET;

  beforeEach(() => {
    process.env.GUEST_TOKEN_SECRET = "test-only-guest-secret-with-at-least-32-chars";
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.GUEST_TOKEN_SECRET;
    else process.env.GUEST_TOKEN_SECRET = previous;
  });

  it("signs and verifies a guest token without exposing the raw token in the hash", () => {
    const token = createGuestToken();
    const signed = signGuestCookieToken(token);
    expect(signed).not.toBeNull();
    expect(verifySignedGuestCookie(signed!)).toBe(token);

    const hash = guestTokenHash(token);
    expect(hash).not.toContain(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects a tampered signature", () => {
    const signed = signGuestCookieToken(createGuestToken())!;
    const tampered = `${signed.slice(0, -1)}${signed.endsWith("0") ? "1" : "0"}`;
    expect(verifySignedGuestCookie(tampered)).toBeNull();
  });
});
