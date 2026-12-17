"use client";

import React from "react";
import Link from "next/link";
import { QrCode, LayoutDashboard, ChefHat, Smartphone, ShieldCheck, Zap } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900">
      <div className="mx-auto max-w-5xl px-6 py-12 space-y-10">
        <div className="rounded-3xl bg-stone-950 p-8 sm:p-12 text-white shadow-xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-600/20 border border-orange-500/40 px-3.5 py-1 text-xs font-bold text-orange-300">
            <QrCode className="h-3.5 w-3.5" />
            <span>QR-Based Smart Restaurant Ordering System</span>
          </div>

          <h1 className="text-3xl font-black tracking-tight sm:text-5xl">
            Smart Contactless Dining
          </h1>
          <p className="max-w-2xl text-sm sm:text-base text-stone-300 leading-relaxed">
            Scan-to-order contactless dining platform with real-time Manager Portal, Kitchen Display
            System (KDS), shared table sessions, waiter alerts, Cashfree UPI webhook payments, and
            Google Review prompts.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-700 bg-stone-900/80 px-5 py-3.5 text-sm font-semibold text-stone-200">
              <Smartphone className="h-4 w-4 text-orange-400" />
              <span>Diners: Scan your table QR code to order</span>
            </div>

            <Link
              href="/manager"
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-sm font-bold text-stone-950 hover:bg-stone-100 transition"
            >
              <LayoutDashboard className="h-4 w-4" />
              <span>Manager Portal</span>
            </Link>

            <Link
              href="/kds"
              className="inline-flex items-center gap-2 rounded-2xl border border-stone-700 bg-stone-900 px-6 py-3.5 text-sm font-bold text-white hover:bg-stone-800 transition"
            >
              <ChefHat className="h-4 w-4 text-amber-400" />
              <span>Kitchen Display (KDS)</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2">
            <Zap className="h-6 w-6 text-orange-700" />
            <h3 className="font-bold text-stone-900">Instant Real-Time Sync</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Orders arrive in the Manager Portal &amp; KDS in under 2 seconds with Web Audio chimes,
              plus automatic Socket.IO reconnection &amp; polling fallback.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2">
            <ShieldCheck className="h-6 w-6 text-emerald-700" />
            <h3 className="font-bold text-stone-900">Signed Tokens &amp; Webhooks</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Non-guessable HMAC-tagged table tokens prevent cross-table access; idempotency keys
              stop double-tap duplicates; Cashfree webhooks verify HMAC-SHA256 signatures.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2">
            <QrCode className="h-6 w-6 text-stone-800" />
            <h3 className="font-bold text-stone-900">Zero-Login Diner Flow</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Guests scan and order immediately, share one running bill per table, pay by UPI or
              Cash, get a GST receipt, and leave Google Reviews.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
