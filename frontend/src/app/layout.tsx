import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "https://frontend-bay-seven-56.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Smart Dining — Contactless QR Menu & Table Ordering",
    template: "%s | Smart Dining",
  },
  description:
    "Browse the live digital menu, customize dishes, track your order from the kitchen, request table service, and pay securely via UPI or cash.",
  applicationName: "Smart Dining",
  manifest: "/manifest.json",
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "/",
    siteName: "Smart Dining",
    title: "Smart Dining — Contactless QR Menu & Table Ordering",
    description:
      "Browse the live digital menu, customize dishes, track kitchen status in real time, and pay seamlessly via UPI or cash.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Smart Dining — Contactless QR Menu & Table Ordering",
    description:
      "Interactive table menu, real-time kitchen tracking, and secure UPI or cash checkout.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#C2410C",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
