import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Digital Table Menu & Ordering",
  description:
    "Browse dishes, customize your order, call a waiter, and view your live bill with instant GST digital receipt.",
  openGraph: {
    title: "Digital Table Menu & Ordering | Smart Dining",
    description:
      "Order directly from your table — live dish availability, real-time kitchen updates, and secure UPI or cash checkout.",
  },
};

export default function TableMenuLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
