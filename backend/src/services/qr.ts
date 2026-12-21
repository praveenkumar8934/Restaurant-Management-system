import crypto from "crypto";
import QRCode from "qrcode";
import { config, getAllowedCorsOrigins } from "../config.js";

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url);
}

/**
 * Resolves the public frontend origin used inside table QR codes so scans from mobile devices
 * always reach the deployed web app instead of localhost.
 */
export function resolvePublicAppBaseUrl(preferredOrigin?: string): string {
  const allowed = new Set(getAllowedCorsOrigins());
  const cleaned = (preferredOrigin || "").trim().replace(/^['"]+|['"]+$/g, "").replace(/\/+$/, "");

  if (cleaned && allowed.has(cleaned) && !isLocalhostUrl(cleaned)) {
    return cleaned;
  }

  const configured = config.appBaseUrl.replace(/\/$/, "");
  if (configured && !isLocalhostUrl(configured)) {
    return configured;
  }

  const firstPublicAllowed = [...allowed].find((u) => !isLocalhostUrl(u));
  if (config.nodeEnv === "production" && firstPublicAllowed) {
    return firstPublicAllowed;
  }

  if (cleaned && allowed.has(cleaned)) {
    return cleaned;
  }

  return configured || "https://smart-dining-qr.vercel.app";
}

/**
 * Generates a high-entropy, non-guessable, HMAC-tagged table token
 * so guests cannot guess another table's URL remotely (PRD 4.1.1).
 */
export function generateTableQrToken(restaurantId: string, tableNumber: number): string {
  const randomPart = crypto.randomBytes(12).toString("hex");
  const sig = crypto
    .createHmac("sha256", config.tableTokenSecret)
    .update(`${restaurantId}:${tableNumber}:${randomPart}`)
    .digest("hex")
    .slice(0, 12);
  return `tbl_${randomPart}_${sig}`;
}

export function buildTableMenuUrl(
  restaurantSlugOrId: string,
  qrToken: string,
  preferredOrigin?: string
): string {
  const base = resolvePublicAppBaseUrl(preferredOrigin);
  return `${base}/t/${restaurantSlugOrId}/${qrToken}`;
}

const qrDataUrlCache = new Map<string, string>();

export async function generateQrDataUrl(url: string): Promise<string> {
  const hit = qrDataUrlCache.get(url);
  if (hit) return hit;

  const dataUrl = await QRCode.toDataURL(url, {
    width: 480,
    margin: 2,
    color: {
      dark: "#1C1917",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
  if (qrDataUrlCache.size > 500) {
    qrDataUrlCache.clear();
  }
  qrDataUrlCache.set(url, dataUrl);
  return dataUrl;
}

export async function generateQrPngBuffer(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    width: 640,
    margin: 2,
    color: {
      dark: "#1C1917",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
}
