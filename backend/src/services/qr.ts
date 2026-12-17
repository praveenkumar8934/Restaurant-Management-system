import crypto from "crypto";
import QRCode from "qrcode";
import { config } from "../config.js";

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

export function buildTableMenuUrl(restaurantSlugOrId: string, qrToken: string): string {
  const base = config.appBaseUrl.replace(/\/$/, "");
  return `${base}/t/${restaurantSlugOrId}/${qrToken}`;
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 480,
    margin: 2,
    color: {
      dark: "#1C1917",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "M",
  });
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
