import OpenGraphImage from "./opengraph-image";

export const runtime = "edge";
export const alt = "Smart Dining — Contactless QR Menu, Kitchen Sync & Rewards";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function TwitterImage() {
  return OpenGraphImage();
}
