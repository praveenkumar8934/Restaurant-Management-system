"use client";

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  QrCode,
  LayoutDashboard,
  ChefHat,
  Smartphone,
  ShieldCheck,
  UtensilsCrossed,
  Sparkles,
  Lock,
  ArrowUpRight,
  BellRing,
  Users,
  SlidersHorizontal,
  Wifi,
  CreditCard,
  Check,
  ChevronDown,
  Layers,
} from "lucide-react";
import type { ScenePreset } from "@/components/landing/DiningHero3D";

const DiningHero3D = dynamic(() => import("@/components/landing/DiningHero3D"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[400px] w-full flex-col items-center justify-center rounded-3xl sm:h-[480px] lg:h-[520px]">
      <Sparkles className="h-6 w-6 animate-pulse text-amber-400" />
      <p className="mt-3 text-xs font-medium tracking-wider uppercase text-stone-400">
        Initializing 3D Table…
      </p>
    </div>
  ),
});

type RoleKey = "guests" | "kitchen" | "managers";

const SCENE_PRESETS: Array<{
  id: ScenePreset;
  label: string;
  caption: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "table",
    label: "Cloche & Dish",
    caption: "Lift the gold cloche to inspect signature dining",
    icon: UtensilsCrossed,
  },
  {
    id: "qr",
    label: "QR Stand",
    caption: "Focus on the illuminated table QR & GPS ring",
    icon: QrCode,
  },
  {
    id: "evening",
    label: "KDS & Bills",
    caption: "Inspect live kitchen ETA & WhatsApp settlement",
    icon: ChefHat,
  },
];

const JOURNEY_STEPS = [
  {
    num: "01",
    eyebrow: "Instant Browser Access",
    title: "Scan the table QR stand",
    description:
      "Diners open the live restaurant menu immediately inside Chrome or Safari—zero app downloads, passwords, or waiting on paper menus.",
  },
  {
    num: "02",
    eyebrow: "Tailored Kitchen Routing",
    title: "Customize & fire rounds live",
    description:
      "Filter Veg or Non-Veg selections, pick portions, spice tiers, and add-ons, then watch each course move from Placed to Preparing and Ready.",
  },
  {
    num: "03",
    eyebrow: "Shared Session Settlement",
    title: "Page staff & pay with GST receipt",
    description:
      "Call a waiter for water or cutlery in one tap, combine rounds on a shared table bill, and settle via UPI, card, or cash with an itemized GST invoice.",
  },
];

const ROLE_WORKSPACES: Record<
  RoleKey,
  {
    label: string;
    eyebrow: string;
    headline: string;
    summary: string;
    highlights: string[];
    ctaHref?: string;
    ctaLabel?: string;
    previewTitle: string;
    previewSubtitle: string;
    previewRows: Array<{ label: string; tag: string; tone: string }>;
    previewFooter: string;
  }
> = {
  guests: {
    label: "Dining Guests",
    eyebrow: "No-Login Mobile Web Menu",
    headline: "A serene digital menu built for the table.",
    summary:
      "Every guest at the table joins one synchronized session, browsing live stock, customizing dishes, and tracking kitchen progress without leaving their conversation.",
    highlights: [
      "Veg / Non-Veg dietary filters & live out-of-stock status",
      "Portion sizes, spice notes & chef instructions per dish",
      "One-tap Call Waiter alerts (Water, Cutlery, Help, Bill)",
      "Online UPI, Card, NetBanking, Wallets or Counter Cash",
    ],
    previewTitle: "Guest Table Session",
    previewSubtitle: "Live shared cart & round tracker",
    previewRows: [
      { label: "Course Customizations & Veg Filters", tag: "Live Menu", tone: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30" },
      { label: "Kitchen Stage Progress Updates", tag: "Preparing", tone: "bg-amber-500/20 text-amber-200 border-amber-400/30" },
      { label: "Water / Cutlery / Check Requests", tag: "1-Tap Alert", tone: "bg-orange-500/20 text-orange-200 border-orange-400/30" },
      { label: "Combined Table GST Settlement", tag: "UPI / Cash", tone: "bg-white/10 text-stone-200 border-white/20" },
    ],
    previewFooter: "Opened directly by scanning any printed table QR code",
  },
  kitchen: {
    label: "Kitchen Display",
    eyebrow: "Dedicated KDS Station",
    headline: "High-contrast tickets synchronized in real time.",
    summary:
      "Built for busy pass counters and kitchen tablets. New rounds arrive immediately over WebSockets with clear dietary indicators, modifier callouts, and audio chimes.",
    highlights: [
      "Instant ticket feed with optional audio arrival chime",
      "Clear Veg/Non-Veg markers, variants & guest notes",
      "One-tap transition: Placed → Accepted → Preparing → Ready",
      "Updates guest phones and floor consoles automatically",
    ],
    ctaHref: "/kds",
    ctaLabel: "Launch Kitchen Display",
    previewTitle: "Kitchen Display Queue",
    previewSubtitle: "Live WebSocket ticket board",
    previewRows: [
      { label: "Incoming Table Rounds + Chime", tag: "New Ticket", tone: "bg-orange-500/20 text-orange-200 border-orange-400/30" },
      { label: "Veg / Non-Veg + Chef Prep Notes", tag: "Verified", tone: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30" },
      { label: "Prep Timer & Course Stage Controls", tag: "In Progress", tone: "bg-amber-500/20 text-amber-200 border-amber-400/30" },
      { label: "Ready-to-Serve Sync to Floor Staff", tag: "Instant Sync", tone: "bg-white/10 text-stone-200 border-white/20" },
    ],
    previewFooter: "Accessible to authorized Kitchen, Manager, and Owner roles",
  },
  managers: {
    label: "Managers & Staff",
    eyebrow: "Full Hospitality Operations",
    headline: "Floor state, menus, QR codes, and GST billing in one place.",
    summary:
      "Oversee dining areas, handle waiter calls, close cash or online bills, toggle item availability, generate printable table QR sheets, and inspect daily sales reports.",
    highlights: [
      "Live Table Floor grouped by dining area (Free, Occupied, Bill)",
      "Menu category manager, pricing, tax & availability toggles",
      "Printable per-table QR generator & signed token rotation",
      "Google OAuth + Owner-approved RBAC roles (Owner to Waiter)",
    ],
    ctaHref: "/manager",
    ctaLabel: "Open Manager Portal",
    previewTitle: "Operations Command Suite",
    previewSubtitle: "8 synchronized management views",
    previewRows: [
      { label: "Live Orders & Dining Floor Map", tag: "Real-Time", tone: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30" },
      { label: "Waiter Alerts & Billing Settlement", tag: "Cash / Online", tone: "bg-amber-500/20 text-amber-200 border-amber-400/30" },
      { label: "Menu Catalog & Printable QR Sheets", tag: "Instant Edit", tone: "bg-orange-500/20 text-orange-200 border-orange-400/30" },
      { label: "Daily Revenue & Staff Access Controls", tag: "RBAC + OAuth", tone: "bg-white/10 text-stone-200 border-white/20" },
    ],
    previewFooter: "Protected by verified JWT sessions and role permissions",
  },
};

const FAQS = [
  {
    question: "Do dining guests need to download an app or register an account?",
    answer:
      "No. Scanning the QR stand on the table opens the live menu immediately in the guest's default phone browser—zero app installs, logins, or personal details required.",
  },
  {
    question: "Can a group seated at one table order rounds onto a single bill?",
    answer:
      "Yes. Everyone scanning the same table QR joins the shared active session, allowing multiple guests to place rounds and view one combined itemized GST bill.",
  },
  {
    question: "Which payment modes are supported when settling the bill?",
    answer:
      "Depending on restaurant configuration, guests can pay online via UPI (Google Pay, PhonePe, Paytm, BHIM), cards, netbanking, and wallets through an authorized payment gateway, or choose cash payment handled by floor staff.",
  },
  {
    question: "How do restaurant managers and kitchen teams sign in securely?",
    answer:
      "Owners, managers, cashiers, waiters, and kitchen staff authenticate via the Manager Portal or Kitchen Display using Google Sign-In or staff credentials approved by the restaurant owner.",
  },
];

export default function HomePage() {
  const [preset, setPreset] = useState<ScenePreset>("table");
  const [activeRole, setActiveRole] = useState<RoleKey>("guests");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const currentRole = ROLE_WORKSPACES[activeRole];

  return (
    <div className="min-h-screen bg-[#F6F2EB] text-stone-900 flex flex-col selection:bg-amber-200 selection:text-stone-950">
      {/* Dark Architectural Wrapper for Sticky Header + Full-Bleed 3D Hero */}
      <div className="bg-[#0B0908] text-white">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0908]/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-stone-950 shadow-sm">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-base font-bold tracking-tight text-white">
                  Smart Dining
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Verified Portal
                </span>
              </div>
            </div>

            <nav className="hidden lg:flex items-center gap-8 text-xs font-medium tracking-wide text-stone-300">
              <a href="#how-it-works" className="hover:text-amber-200 transition">
                Experience
              </a>
              <a href="#portals" className="hover:text-amber-200 transition">
                Workspaces
              </a>
              <a href="#capabilities" className="hover:text-amber-200 transition">
                Capabilities
              </a>
              <a href="#faq" className="hover:text-amber-200 transition">
                FAQ
              </a>
            </nav>

            <div className="flex items-center gap-2">
              <Link
                href="/owner"
                className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-amber-300/30 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 transition"
              >
                Owner Suite
              </Link>
              <Link
                href="/manager"
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-stone-100 hover:bg-white/10 transition"
              >
                Manager Portal
              </Link>
              <Link
                href="/kds"
                className="rounded-xl bg-amber-200 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-100 transition"
              >
                Kitchen Display
              </Link>
            </div>
          </div>
        </header>

        {/* Full-Bleed Obsidian Hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-amber-500/10 blur-[130px]"
          />

          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 pt-10 pb-16 lg:grid-cols-12 lg:gap-8 lg:pt-14 lg:pb-20">
            {/* Editorial Copy Column */}
            <div className="lg:col-span-6 space-y-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-200">
                <QrCode className="h-3.5 w-3.5" />
                <span>Interactive 3D Dining Suite</span>
              </div>

              <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
                Table service,{" "}
                <span className="font-serif italic font-normal text-amber-200">
                  reimagined
                </span>{" "}
                for every seat.
              </h1>

              <p className="max-w-xl text-sm sm:text-base text-stone-300 leading-relaxed">
                Guests scan the table QR stand to explore today&apos;s live menu, customize
                dishes, page their waiter, and settle combined GST bills—while kitchen and floor
                teams stay synchronized in real time.
              </p>

              {/* Guest Camera Prompt */}
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs sm:text-sm text-stone-200 max-w-lg">
                <Smartphone className="h-4 w-4 shrink-0 text-amber-300" />
                <span>Guests: Point your phone camera at your table QR stand to begin.</span>
              </div>

              {/* Staff Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/manager"
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-white px-6 py-3.5 text-sm font-bold text-stone-950 shadow-lg hover:brightness-105 transition"
                >
                  <LayoutDashboard className="h-4 w-4 text-orange-800" />
                  <span>Staff &amp; Manager Portal</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>

                <Link
                  href="/kds"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition"
                >
                  <ChefHat className="h-4 w-4 text-amber-300" />
                  <span>Kitchen Display</span>
                </Link>
              </div>

              {/* Architectural Spec Bar */}
              <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-6 max-w-lg">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-200">
                    Zero App
                  </div>
                  <div className="mt-1 text-[11px] text-stone-400">
                    Runs in phone browser
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-200">
                    Live KDS Sync
                  </div>
                  <div className="mt-1 text-[11px] text-stone-400">
                    WebSocket order routing
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-200">
                    GST Checkout
                  </div>
                  <div className="mt-1 text-[11px] text-stone-400">
                    UPI, Card &amp; Cash ready
                  </div>
                </div>
              </div>
            </div>

            {/* Seamless 3D Stage Column */}
            <div className="lg:col-span-6 space-y-4">
              <DiningHero3D preset={preset} onSelectPreset={setPreset} />

              <div
                role="group"
                aria-label="3D Table View Presets"
                className="mx-auto grid max-w-lg grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5 backdrop-blur-md"
              >
                {SCENE_PRESETS.map((item) => {
                  const Icon = item.icon;
                  const active = preset === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreset(item.id)}
                      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? "bg-amber-200 text-stone-950 shadow-sm"
                          : "text-stone-300 hover:bg-white/10 hover:text-white"
                      }`}
                      title={item.caption}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Main Editorial Surface */}
      <main className="flex-1">
        {/* Section 1: Architectural Ruled Timeline (No Generic Card Grid) */}
        <section id="how-it-works" className="scroll-mt-20 border-b border-stone-300/70">
          <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-orange-800">
                  The Table Flow
                </p>
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-950">
                  Three effortless beats from{" "}
                  <span className="font-serif italic font-normal text-orange-800">
                    seat to settlement
                  </span>
                  .
                </h2>
              </div>
              <p className="text-xs font-medium text-stone-600 max-w-xs">
                Built so guests spend time dining together rather than flagging down paper menus or
                checks.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-stone-300/80 border-y border-stone-300/80">
              {JOURNEY_STEPS.map((item) => (
                <div
                  key={item.num}
                  className="py-8 md:py-10 md:px-8 first:md:pl-0 last:md:pr-0 space-y-4"
                >
                  <div className="flex items-baseline justify-between">
                    <span className="font-serif text-4xl italic text-stone-400">{item.num}</span>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-orange-800">
                      {item.eyebrow}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-stone-950">
                    {item.title}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Interactive Role Switcher + Live Console Preview */}
        <section id="portals" className="scroll-mt-20 bg-white border-b border-stone-200/80">
          <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20 space-y-10">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-orange-800">
                  Connected Workspaces
                </p>
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-950">
                  Explore how every role works off one live state.
                </h2>
              </div>

              {/* Segmented Role Tabs */}
              <div
                role="tablist"
                aria-label="Hospitality Workspaces"
                className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-stone-200 bg-[#F6F2EB] p-1.5"
              >
                {(Object.keys(ROLE_WORKSPACES) as RoleKey[]).map((key) => {
                  const selected = activeRole === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveRole(key)}
                      className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                        selected
                          ? "bg-stone-950 text-amber-100 shadow-xs"
                          : "text-stone-600 hover:text-stone-950"
                      }`}
                    >
                      {ROLE_WORKSPACES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Split Surface */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 rounded-3xl border border-stone-200 bg-[#FAF7F2] p-7 sm:p-9 flex flex-col justify-between space-y-7">
                <div className="space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-800">
                    <Layers className="h-3 w-3" />
                    {currentRole.eyebrow}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-950">
                    {currentRole.headline}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">{currentRole.summary}</p>

                  <ul className="space-y-3 pt-2">
                    {currentRole.highlights.map((pt) => (
                      <li key={pt} className="flex items-start gap-3 text-sm text-stone-800">
                        <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {currentRole.ctaHref && currentRole.ctaLabel ? (
                  <div className="pt-4 border-t border-stone-200/80">
                    <Link
                      href={currentRole.ctaHref}
                      className="inline-flex items-center gap-2 rounded-xl bg-stone-950 px-5 py-3 text-xs font-bold text-white hover:bg-stone-800 transition"
                    >
                      <span>{currentRole.ctaLabel}</span>
                      <ArrowUpRight className="h-4 w-4 text-amber-300" />
                    </Link>
                  </div>
                ) : (
                  <div className="pt-4 border-t border-stone-200/80 flex items-center gap-2 text-xs font-medium text-stone-500">
                    <QrCode className="h-4 w-4 text-orange-700" />
                    <span>Guests scan their physical table QR stand to open this interface.</span>
                  </div>
                )}
              </div>

              {/* Architectural Dark Preview Frame */}
              <div className="lg:col-span-6 rounded-3xl bg-gradient-to-br from-[#14100E] via-[#1B1410] to-[#0B0908] p-7 sm:p-9 text-white flex flex-col justify-between shadow-xl border border-stone-800">
                <div className="space-y-6">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <div>
                      <h4 className="text-base font-bold text-white">
                        {currentRole.previewTitle}
                      </h4>
                      <p className="text-xs text-stone-400">{currentRole.previewSubtitle}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Synced
                    </span>
                  </div>

                  <div className="space-y-3">
                    {currentRole.previewRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5"
                      >
                        <span className="text-xs sm:text-sm font-medium text-stone-100">
                          {row.label}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${row.tone}`}
                        >
                          {row.tag}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-stone-400">
                  <span>{currentRole.previewFooter}</span>
                  <span className="text-amber-200 font-semibold">Real-Time State</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Asymmetric Bento Grid */}
        <section id="capabilities" className="scroll-mt-20">
          <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20 space-y-10">
            <div className="space-y-2 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-orange-800">
                Platform Capabilities
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-950">
                Designed around real dining room operations.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Wide Obsidian Tile */}
              <div className="md:col-span-7 rounded-3xl bg-[#14100E] text-white p-7 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                    <Wifi className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-200/80">
                    WebSocket Core
                  </span>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold">Synchronized Floor &amp; Kitchen State</h3>
                  <p className="text-sm text-stone-300 leading-relaxed">
                    Every order placement, kitchen status change, waiter alert, and bill settlement
                    propagates across guest phones, KDS screens, and manager desks via Socket.IO.
                  </p>
                </div>
              </div>

              {/* Champagne Tile */}
              <div className="md:col-span-5 rounded-3xl bg-[#EAE1D3] text-stone-950 p-7 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-950 text-amber-200">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-stone-600">
                    Settlement
                  </span>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold">UPI, Cards &amp; GST Invoices</h3>
                  <p className="text-sm text-stone-700 leading-relaxed">
                    Supports digital payment gateway checkout and cash handover at the counter with
                    itemized tax breakdowns.
                  </p>
                </div>
              </div>

              {/* Ivory Tile 1 */}
              <div className="md:col-span-4 rounded-3xl border border-stone-200 bg-white p-7 space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-700">
                  <Users className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-stone-950">Shared Table Sessions</h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Everyone seated together shares the active table cart and round history so groups
                  settle one unified check.
                </p>
              </div>

              {/* Ivory Tile 2 */}
              <div className="md:col-span-4 rounded-3xl border border-stone-200 bg-white p-7 space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                  <BellRing className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-stone-950">Instant Waiter Paging</h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Targeted guest requests for drinking water, cutlery, server help, or bill check
                  surface immediately in staff alerts.
                </p>
              </div>

              {/* Ivory Tile 3 */}
              <div className="md:col-span-4 rounded-3xl border border-stone-200 bg-white p-7 space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <SlidersHorizontal className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-stone-950">Live Menu &amp; Reports</h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Update dish stock, variants, tax rates, and printable QR codes in real time
                  alongside daily revenue summaries.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Security Architecture & Expandable FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-stone-300/70 bg-white/70">
          <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Security Pillar */}
            <div className="lg:col-span-5 rounded-3xl bg-[#0F0D0B] text-white p-8 flex flex-col justify-between space-y-8">
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Security Architecture</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                  Guest privacy by default. Verified control for staff.
                </h2>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Diners order without sharing personal accounts or storing payment cards on house
                  devices, while every staff workspace verifies signed sessions and roles.
                </p>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-5 text-xs text-stone-200">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>HTTPS-encrypted requests &amp; verified payment webhooks</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Google OAuth &amp; owner-approved staff role access</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Unique signed QR tokens per restaurant dining table</span>
                </div>
              </div>
            </div>

            {/* Expandable FAQ Accordion */}
            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-orange-800">
                  Common Questions
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-stone-950">
                  Everything guests &amp; operators ask
                </h2>
              </div>

              <div className="divide-y divide-stone-300/80 border-y border-stone-300/80">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.question}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 py-5 text-left"
                      >
                        <span className="text-sm sm:text-base font-bold text-stone-950">
                          {item.question}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 ${
                            isOpen ? "rotate-180 text-orange-800" : ""
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="pb-5 pr-8 text-xs sm:text-sm text-stone-600 leading-relaxed">
                          {item.answer}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Closing Architectural Band */}
        <section className="bg-[#0B0908] text-white border-t border-white/10">
          <div className="mx-auto max-w-7xl px-6 py-14 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300">
                Hospitality Operations
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Ready for floor service or kitchen pass?
              </h2>
              <p className="text-sm text-stone-400">
                Sign in to manage dining tables, menus, and GST billing, or open the live Kitchen
                Display.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/manager/login"
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-200 px-6 py-3.5 text-xs font-bold text-stone-950 hover:bg-amber-100 transition"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>Staff Sign In</span>
              </Link>
              <Link
                href="/kds"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-6 py-3.5 text-xs font-semibold text-white hover:bg-white/10 transition"
              >
                <ChefHat className="h-4 w-4 text-amber-300" />
                <span>Launch Kitchen Display</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#070605] border-t border-white/10 py-6 px-6 text-xs text-stone-400">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-medium text-stone-300">
            <UtensilsCrossed className="h-3.5 w-3.5 text-amber-300" />
            <span>Smart Dining • Contactless QR Table Ordering &amp; Hospitality Suite</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#how-it-works" className="hover:text-white transition">
              Experience
            </a>
            <a href="#portals" className="hover:text-white transition">
              Workspaces
            </a>
            <Link href="/manager/login" className="hover:text-white transition">
              Manager Login
            </Link>
            <Link href="/kds" className="hover:text-white transition">
              Kitchen Display
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
