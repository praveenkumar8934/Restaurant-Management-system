import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/** Short fingerprint derived from bcrypt hash so rotating passcode invalidates old tokens. */
export function getPasscodeFingerprint(passcodeHash: string): string {
  return crypto.createHash("sha256").update(passcodeHash).digest("hex").slice(0, 16);
}

export function signKdsUnlockToken(restaurantId: string, passcodeHash: string): string {
  return jwt.sign(
    {
      type: "kds_unlock",
      restaurantId,
      fp: getPasscodeFingerprint(passcodeHash),
    },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "12h" }
  );
}

export function verifyKdsUnlockToken(
  token: string | undefined,
  restaurantId: string,
  passcodeHash: string
): boolean {
  if (!token || !passcodeHash) return false;
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
    }) as {
      type?: string;
      restaurantId?: string;
      fp?: string;
    };
    if (decoded.type !== "kds_unlock" || decoded.restaurantId !== restaurantId || !decoded.fp) {
      return false;
    }
    return timingSafeEquals(decoded.fp, getPasscodeFingerprint(passcodeHash));
  } catch {
    return false;
  }
}
