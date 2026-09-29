import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function generateSecret() {
  return randomBytes(32).toString("hex");
}

export function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

// Constant-time check of a received secret against a stored hashSecret() value.
export function secretMatchesHash(secret: string, hash: string) {
  const received = Buffer.from(hashSecret(secret), "hex");
  const expected = Buffer.from(hash, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
