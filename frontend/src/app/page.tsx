"use client";

import React from "react";
import Link from "next/link";
import {
  QrCode,
  LayoutDashboard,
  ChefHat,
  Smartphone,
  ShieldCheck,
  Clock,
  Receipt,
  UtensilsCrossed,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900 flex flex-col">
      {/* Top Minimal Brand Bar */}
      <header className="border-b border-stone-200/80 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 text-white shadow-xs">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <span className="font-extrabold tracking-tight text-stone-950 text-base">
                Smart Dining
              </span>
              <span className="hidden sm:inline-block ml-2 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                Verified Portal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/manager"
              className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-800 hover:bg-stone-50 transition"
            >
              Manager Portal
            </Link>
            <Link
              href="/kds"
              className="rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800 transition"
            >
              Kitchen Display
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12 space-y-10">
        <section className="rounded-3xl bg-gradient-to-br from-stone-950 via-stone-900 to-[#2E1810] p-8 sm:p-12 text-white shadow-xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-600/20 border border-orange-500/40 px-3.5 py-1 text-xs font-bold text-orange-300">
            <QrCode className="h-3.5 w-3.5" />
            <span>Contactless Table Ordering</span>
          </div>

          <h1 className="text-3xl font-black tracking-tight sm:text-5xl leading-[1.1]">
            Dine effortlessly from your table.
          </h1>
          <p className="max-w-2xl text-sm sm:text-base text-stone-300 leading-relaxed">
            Scan the QR code placed on your restaurant table to view today&apos;s live menu,
            customize your dishes, notify your waiter, and settle your bill securely via UPI, card,
            or cash.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white">
              <Smartphone className="h-4 w-4 text-orange-400" />
              <span>Guests: Scan your table QR code with your phone camera</span>
            </div>

            <Link
              href="/manager"
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-sm font-bold text-stone-950 hover:bg-stone-100 transition"
            >
              <LayoutDashboard className="h-4 w-4" />
              <span>Staff &amp; Manager Sign In</span>
            </Link>

            <Link
              href="/kds"
              className="inline-flex items-center gap-2 rounded-2xl border border-stone-700 bg-stone-900/80 px-6 py-3.5 text-sm font-bold text-white hover:bg-stone-800 transition"
            >
              <ChefHat className="h-4 w-4 text-amber-400" />
              <span>Kitchen Display</span>
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-stone-200/80 bg-white p-6 space-y-2 shadow-2xs">
            <Clock className="h-6 w-6 text-orange-700" />
            <h2 className="font-bold text-stone-900">Instant Kitchen Updates</h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Orders go straight to the kitchen screen with live preparation tracking so your table
              knows exactly when dishes are ready.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/80 bg-white p-6 space-y-2 shadow-2xs">
            <ShieldCheck className="h-6 w-6 text-emerald-700" />
            <h2 className="font-bold text-stone-900">No Login &amp; Protected Payments</h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Guests never need to download an app or share personal details. Online payments run
              through an RBI-authorised payment gateway.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200/80 bg-white p-6 space-y-2 shadow-2xs">
            <Receipt className="h-6 w-6 text-stone-800" />
            <h2 className="font-bold text-stone-900">Shared Bill &amp; GST Receipt</h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Everyone at your table can add dishes to one combined bill and receive an itemized
              GST-compliant digital receipt.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200/80 bg-white/60 py-5 px-6 text-center text-xs text-stone-500">
        <span>Secured over HTTPS • Contactless Table Dining &amp; Hospitality Operations</span>
      </footer>
    </div>
  );
}
