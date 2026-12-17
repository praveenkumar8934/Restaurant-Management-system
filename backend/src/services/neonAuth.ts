import { createRemoteJWKSet, jwtVerify } from "jose";
import { config } from "../config.js";

export interface VerifiedNeonUser {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

type TokenVerifier = (token: string) => Promise<VerifiedNeonUser>;

let jwksCache: ReturnType<typeof createRemoteJWKSet> | null = null;
let testVerifierOverride: TokenVerifier | null = null;

export function setNeonTokenVerifierForTests(verifier: TokenVerifier | null) {
  testVerifierOverride = verifier;
}

function getJwks() {
  if (!config.neonAuthJwksUrl) {
    throw new Error("NEON_AUTH_JWKS_URL is not configured");
  }
  if (!jwksCache) {
    jwksCache = createRemoteJWKSet(new URL(config.neonAuthJwksUrl));
  }
  return jwksCache;
}

export async function verifyNeonAuthToken(token: string): Promise<VerifiedNeonUser> {
  if (testVerifierOverride) {
    return testVerifierOverride(token);
  }
  if (!config.neonAuthBaseUrl || !config.neonAuthJwksUrl) {
    throw new Error("Neon Auth is not configured on the server");
  }

  const base = config.neonAuthBaseUrl.replace(/\/$/, "");
  const origin = new URL(base).origin;

  const { payload } = await jwtVerify(token, getJwks(), {
    issuer: [origin, base],
  });

  const email = typeof payload.email === "string" ? payload.email.toLowerCase().trim() : "";
  const emailVerified = Boolean(payload.email_verified ?? payload.emailVerified);
  const name =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim()
      : email.split("@")[0] || "Manager";

  if (!email) {
    throw new Error("Token does not contain an email claim");
  }

  return {
    sub: String(payload.sub || ""),
    email,
    emailVerified,
    name,
  };
}
