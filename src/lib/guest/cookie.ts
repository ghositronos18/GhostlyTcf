import "server-only";

import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";

export const GUEST_COOKIE_NAME = "ghostly_guest";

export function getGuestSecret(): string | null {
  const secret = process.env.GUEST_TOKEN_SECRET?.trim();
  return secret && secret.length >= 32 ? secret : null;
}

export function createGuestToken(): string {
  return randomBytes(32).toString("base64url");
}

export function guestTokenHash(token: string): string | null {
  const secret = getGuestSecret();
  if (!secret || !token || token.length > 2048) return null;
  return createHmac("sha256", secret).update(token, "utf8").digest("hex");
}

export function hmacIdentifier(value: string): string | null {
  const secret = getGuestSecret();
  if (!secret || !value) return null;
  return createHmac("sha256", secret).update(value, "utf8").digest("hex");
}

export function signGuestCookieToken(token: string): string | null {
  const signature = hmacIdentifier(token);
  return signature ? `${token}.${signature}` : null;
}

export function verifySignedGuestCookie(value: string): string | null {
  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;
  const token = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const expected = hmacIdentifier(token);
  if (!expected) return null;
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? token : null;
}

export function verifyGuestTokenHash(token: string, expectedHash: string): boolean {
  const actual = guestTokenHash(token);
  if (!actual) return false;
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expectedHash, "utf8");
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}
