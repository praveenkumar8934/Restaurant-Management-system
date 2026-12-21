import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });

function cleanEnvValue(raw: string | undefined): string {
  return (raw || "").trim().replace(/^['"]+|['"]+$/g, "").replace(/\/+$/, "");
}

const isProd = (process.env.NODE_ENV || "development") === "production";
const DEFAULT_PROD_APP_URL = "https://smart-dining-qr.vercel.app";
const DEFAULT_PROD_API_URL = "https://restaurant-management-system-gu7f.onrender.com";

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  jwtSecret: process.env.JWT_SECRET || "naveen-restaurant-dev-jwt-secret",
  tableTokenSecret: process.env.TABLE_TOKEN_SECRET || "naveen-restaurant-table-hmac-secret",
  corsOrigin: process.env.CORS_ORIGIN || (isProd ? DEFAULT_PROD_APP_URL : "http://localhost:3000"),
  appBaseUrl:
    cleanEnvValue(process.env.APP_BASE_URL) ||
    (isProd ? DEFAULT_PROD_APP_URL : "http://localhost:3000"),
  apiBaseUrl:
    cleanEnvValue(process.env.API_BASE_URL) ||
    (isProd ? DEFAULT_PROD_API_URL : "http://localhost:4000"),
  paymentProvider: (process.env.PAYMENT_PROVIDER || "cashfree").toLowerCase(),
  cashfreeEnv: process.env.CASHFREE_ENV || "sandbox",
  cashfreeAppId: process.env.CASHFREE_APP_ID || "",
  cashfreeSecretKey: process.env.CASHFREE_SECRET_KEY || "",
  cashfreeWebhookSecret: process.env.CASHFREE_WEBHOOK_SECRET || "naveen-sandbox-webhook-secret",
  neonAuthBaseUrl: cleanEnvValue(process.env.NEON_AUTH_BASE_URL),
  neonAuthJwksUrl: cleanEnvValue(process.env.NEON_AUTH_JWKS_URL),
  whatsappCloudToken: process.env.WHATSAPP_CLOUD_TOKEN || "",
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
};

/**
 * Normalizes allowed CORS origins from env vars and includes the known deployed frontend origins.
 */
export function getAllowedCorsOrigins(): string[] {
  const candidates = [
    ...config.corsOrigin.split(","),
    config.appBaseUrl,
    DEFAULT_PROD_APP_URL,
    "https://frontend-praveenkumar8934s-projects.vercel.app",
  ];
  if (!isProd) {
    candidates.push("http://localhost:3000");
  }
  const normalized = new Set<string>();
  for (const item of candidates) {
    const clean = cleanEnvValue(item);
    if (clean) normalized.add(clean);
  }
  return [...normalized];
}

const VERCEL_PREVIEW_ORIGIN_RE =
  /^https:\/\/(?:smart-dining-qr|frontend)-[a-z0-9-]+-praveenkumar8934s-projects\.vercel\.app$/i;
const LOCAL_DEV_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser clients (curl, server-to-server, mobile apps)
  const clean = cleanEnvValue(origin);
  if (getAllowedCorsOrigins().includes(clean)) return true;
  if (VERCEL_PREVIEW_ORIGIN_RE.test(clean)) return true;
  if (!isProd && LOCAL_DEV_ORIGIN_RE.test(clean)) return true;
  return false;
}

const DEV_SECRETS = new Set([
  "naveen-restaurant-dev-jwt-secret",
  "naveen-restaurant-dev-jwt-secret-change-in-prod",
  "naveen-restaurant-table-hmac-secret",
  "naveen-restaurant-table-hmac-secret-change-in-prod",
]);

export function validateProductionConfig() {
  if (config.nodeEnv !== "production") return;
  if (!process.env.JWT_SECRET || DEV_SECRETS.has(config.jwtSecret)) {
    throw new Error("FATAL: JWT_SECRET must be set to a strong unique secret in production.");
  }
  if (!process.env.TABLE_TOKEN_SECRET || DEV_SECRETS.has(config.tableTokenSecret)) {
    throw new Error("FATAL: TABLE_TOKEN_SECRET must be set to a strong unique secret in production.");
  }
  if (!process.env.DATABASE_URL) {
    throw new Error("FATAL: DATABASE_URL must be configured in production.");
  }
}
