"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Download,
  ExternalLink,
  Gift,
  MessageCircle,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Ticket,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR, formatTime } from "@/lib/format";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface CustomerOrderItem {
  id: string;
  itemName: string;
  isVeg: boolean;
  quantity: number;
  variantName: string;
  lineTotal: number;
  note: string;
}

interface CustomerSessionHistory {
  sessionId: string;
  tableNumber: number | null;
  tableName: string;
  tableArea: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  appliedOfferCode: string;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  whatsappDispatchStatus: string;
  rating: number | null;
  orders: Array<{
    id: string;
    roundNumber: number;
    status: string;
    notes: string;
    subtotal: number;
    taxAmount: number;
    createdAt: string;
    items: CustomerOrderItem[];
  }>;
}

export interface RegisteredCustomerSummary {
  customerKey: string;
  name: string;
  phone: string;
  whatsapp: string;
  firstVisitAt: string;
  lastVisitAt: string;
  visitsCount: number;
  ordersCount: number;
  totalSpent: number;
  checkInsCount?: number;
  totalCheckIns?: number;
  eligibleToScratch?: boolean;
  pendingNextDay?: boolean;
  activeReward?: {
    id: string;
    wonItemName: string;
    wonItemPrice: number;
    status: string;
  } | null;
  redeemedRewardsCount?: number;
  recentRewards?: Array<{
    id: string;
    wonItemName: string;
    wonItemPrice: number;
    status: string;
    scratchedAt: string;
    redeemedAt: string | null;
  }>;
  favoriteDishes: Array<{ name: string; count: number }>;
  sessions: CustomerSessionHistory[];
}

interface CustomersTabProps {
  token: string;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

type SortMode = "recent" | "spend" | "visits";

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? "");
  return `"${s.replaceAll('"', '""')}"`;
}

export function CustomersTab({ token, mode = "dark", theme }: CustomersTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [customers, setCustomers] = useState<RegisteredCustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortMode>("recent");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const loadCustomers = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const res = await apiFetch<{ customers: RegisteredCustomerSummary[] }>(
          "/api/manager/customers",
          { token }
        );
        const list = res.customers || [];
        setCustomers(list);
        setSelectedKey((prev) =>
          prev && list.some((c) => c.customerKey === prev)
            ? prev
            : list[0]?.customerKey || null
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load registered customers");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = q
      ? customers.filter((c) => {
          if (
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.whatsapp.toLowerCase().includes(q)
          ) {
            return true;
          }
          return c.sessions.some((sess) =>
            sess.orders.some((ord) =>
              ord.items.some((it) => it.itemName.toLowerCase().includes(q))
            )
          );
        })
      : customers;

    return [...matched].sort((a, b) => {
      if (sortBy === "spend") return b.totalSpent - a.totalSpent;
      if (sortBy === "visits") return b.visitsCount - a.visitsCount;
      return new Date(b.lastVisitAt).getTime() - new Date(a.lastVisitAt).getTime();
    });
  }, [customers, query, sortBy]);

  const selectedCustomer =
    filteredCustomers.find((c) => c.customerKey === selectedKey) ||
    filteredCustomers[0] ||
    null;

  const totals = useMemo(() => {
    const totalCustomers = customers.length;
    const repeatCustomers = customers.filter((c) => c.visitsCount > 1).length;
    const totalOrders = customers.reduce((sum, c) => sum + c.ordersCount, 0);
    const totalSpend = customers.reduce((sum, c) => sum + c.totalSpent, 0);
    return { totalCustomers, repeatCustomers, totalOrders, totalSpend };
  }, [customers]);

  const handleExportCsv = () => {
    const headers = [
      "Customer Name",
      "Mobile Number",
      "WhatsApp Number",
      "Visits",
      "Orders",
      "Check-Ins Cycle",
      "Rewards Redeemed",
      "Total Spend (INR)",
      "First Visit",
      "Last Visit",
      "Top Dishes",
    ];
    const rows = filteredCustomers.map((c) => [
      c.name,
      c.phone,
      c.whatsapp,
      c.visitsCount,
      c.ordersCount,
      `${c.checkInsCount ?? 0}/6`,
      c.redeemedRewardsCount ?? 0,
      c.totalSpent,
      c.firstVisitAt,
      c.lastVisitAt,
      c.favoriteDishes.map((d) => `${d.name} (${d.count})`).join("; "),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "registered-customers.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const orderPillCls = (status: string) => {
    if (isLight) {
      switch (status) {
        case "SERVED":
          return "border-emerald-300 bg-emerald-50 text-emerald-800";
        case "CANCELLED":
          return "border-rose-300 bg-rose-50 text-rose-800";
        case "READY":
          return "border-sky-300 bg-sky-50 text-sky-800";
        default:
          return "border-amber-300 bg-amber-50 text-amber-800";
      }
    }
    switch (status) {
      case "SERVED":
        return "border-emerald-400/35 bg-emerald-500/15 text-emerald-200";
      case "CANCELLED":
        return "border-rose-400/35 bg-rose-500/15 text-rose-200";
      case "READY":
        return "border-cyan-400/35 bg-cyan-500/15 text-cyan-200";
      default:
        return "border-amber-400/35 bg-amber-500/15 text-amber-200";
    }
  };

  if (loading) {
    return (
      <div className={`p-10 flex flex-col items-center justify-center gap-3 ${s.mutedText}`}>
        <Sparkles className="h-5 w-5 animate-pulse" style={{ color: t.accentHex }} />
        <span className="text-xs font-semibold uppercase tracking-widest">
          Loading Registered Customers…
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            isLight
              ? "border-rose-300 bg-rose-50 text-rose-800"
              : "border-rose-400/35 bg-rose-500/15 text-rose-200"
          }`}
        >
          {error}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`${s.tile} p-4`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <Users className="h-4 w-4" style={{ color: t.accentHex }} />
            <span>Registered Guests</span>
          </div>
          <div className={`mt-1.5 text-2xl font-black tabular-nums ${s.headingText}`}>
            {totals.totalCustomers}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Verified mobile / WhatsApp</div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <UserCheck className="h-4 w-4 text-emerald-500" />
            <span>Repeat Diners</span>
          </div>
          <div className={`mt-1.5 text-2xl font-black tabular-nums ${s.headingText}`}>
            {totals.repeatCustomers}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Visited more than once</div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <ShoppingBag className="h-4 w-4" style={{ color: t.secondaryHex }} />
            <span>Guest Order Rounds</span>
          </div>
          <div className={`mt-1.5 text-2xl font-black tabular-nums ${s.headingText}`}>
            {totals.totalOrders}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Non-cancelled rounds</div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <TrendingUp className="h-4 w-4 text-amber-500" />
            <span>Tracked Spend</span>
          </div>
          <div className={`mt-1.5 text-2xl font-black tabular-nums ${s.headingText}`}>
            {formatINR(totals.totalSpend)}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Cumulative registered bills</div>
        </div>
      </div>

      {/* Search, Sort & Export Toolbar */}
      <div className={`${s.tile} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className={`h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${s.mutedText}`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by customer name, mobile, WhatsApp, or dish ordered…"
            className={`${s.input} !pl-10`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "recent", label: "Recent Visit" },
              { id: "spend", label: "Top Spend" },
              { id: "visits", label: "Most Visits" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                sortBy === opt.id ? t.activeNavCls : s.ghostBtn
              }`}
            >
              {opt.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              loadCustomers(true);
            }}
            className={`rounded-xl p-2 ${s.ghostBtn}`}
            title="Refresh customer directory"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>

          {filteredCustomers.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${s.ghostBtn}`}
            >
              <Download className="h-3.5 w-3.5" style={{ color: t.accentHex }} />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Master-Detail Customer Directory & Order History Timeline */}
      {filteredCustomers.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-12 text-center space-y-2 ${
            isLight ? "border-slate-300 bg-white/50" : "border-white/15 bg-black/20"
          }`}
        >
          <Users className={`h-9 w-9 mx-auto ${s.subtleText}`} />
          <div className={`text-sm font-bold ${s.headingText}`}>
            {customers.length === 0
              ? "No Registered Customers Yet"
              : "No Matching Customers Found"}
          </div>
          <p className={`text-xs max-w-md mx-auto ${s.mutedText}`}>
            {customers.length === 0
              ? "When customers log in from the table QR menu with their name and mobile/WhatsApp number, their profile and complete order history will appear here."
              : "Try searching with another name, mobile number, or dish name."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Registered Customers List */}
          <div className={`lg:col-span-5 space-y-2.5 max-h-[680px] overflow-y-auto pr-1 ${s.scrollCls}`}>
            {filteredCustomers.map((c) => {
              const active = selectedCustomer?.customerKey === c.customerKey;
              return (
                <button
                  key={c.customerKey}
                  type="button"
                  onClick={() => setSelectedKey(c.customerKey)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all duration-200 ${
                    active
                      ? `${t.activeNavCls} scale-[1.01]`
                      : `${s.tile} opacity-95 hover:opacity-100`
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${t.accentGradient} text-xs font-black text-white shadow`}
                      >
                        {(c.name || "G").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className={`truncate text-sm font-extrabold ${s.headingText}`}>
                          {c.name}
                        </div>
                        <div className={`truncate text-xs ${s.mutedText}`}>
                          {c.phone || c.whatsapp || "Phone not provided"}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-black tabular-nums" style={{ color: t.accentHex }}>
                        {formatINR(c.totalSpent)}
                      </div>
                      <div className={`text-[10px] font-semibold ${s.mutedText}`}>
                        {c.visitsCount} visit{c.visitsCount === 1 ? "" : "s"} • {c.ordersCount} order
                        {c.ordersCount === 1 ? "" : "s"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className={s.mutedText}>
                      Last visit: {formatShortDate(c.lastVisitAt)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          c.activeReward || c.eligibleToScratch
                            ? isLight
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-amber-400/40 bg-amber-500/20 text-amber-200"
                            : isLight
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                        }`}
                      >
                        {c.activeReward
                          ? `🎁 Won: ${c.activeReward.wonItemName}`
                          : c.eligibleToScratch
                          ? "✨ Card Unlocked"
                          : `✓ ${c.checkInsCount ?? 0}/6 Check-Ins`}
                      </span>
                      {c.favoriteDishes[0] && (
                        <span
                          className={`truncate max-w-[140px] rounded-full border px-2 py-0.5 text-[10px] font-bold ${t.badgeCls}`}
                        >
                          Top: {c.favoriteDishes[0].name}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Customer Order History Inspector */}
          {selectedCustomer && (
            <div className={`${s.tile} lg:col-span-7 p-5 space-y-5`}>
              {/* Customer Profile Header */}
              <div
                className={`flex flex-wrap items-start justify-between gap-4 border-b pb-4 ${s.divider}`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${t.accentGradient} text-sm font-black text-white shadow-lg`}
                  >
                    {(selectedCustomer.name || "G").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className={`text-lg font-extrabold ${s.headingText}`}>
                      {selectedCustomer.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                      {selectedCustomer.phone && (
                        <a
                          href={`tel:${selectedCustomer.phone.replace(/\s+/g, "")}`}
                          className={`inline-flex items-center gap-1 font-semibold hover:underline ${s.bodyText}`}
                        >
                          <Phone className="h-3.5 w-3.5" style={{ color: t.accentHex }} />
                          <span>{selectedCustomer.phone}</span>
                        </a>
                      )}
                      {selectedCustomer.whatsapp && (
                        <a
                          href={`https://wa.me/${selectedCustomer.whatsapp.replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                            isLight ? "text-emerald-700" : "text-emerald-300"
                          }`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WhatsApp: {selectedCustomer.whatsapp}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}>
                    Lifetime Spend
                  </div>
                  <div className="text-2xl font-black tabular-nums" style={{ color: t.accentHex }}>
                    {formatINR(selectedCustomer.totalSpent)}
                  </div>
                </div>
              </div>

              {/* Visit & Dish Insights */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div
                  className={`rounded-xl border p-2.5 ${
                    isLight ? "border-slate-200 bg-slate-50/80" : "border-white/[0.08] bg-black/25"
                  }`}
                >
                  <div className={`text-[10px] ${s.mutedText}`}>Total Visits</div>
                  <div className={`font-extrabold mt-0.5 ${s.headingText}`}>
                    {selectedCustomer.visitsCount}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-2.5 ${
                    isLight ? "border-slate-200 bg-slate-50/80" : "border-white/[0.08] bg-black/25"
                  }`}
                >
                  <div className={`text-[10px] ${s.mutedText}`}>Order Rounds</div>
                  <div className={`font-extrabold mt-0.5 ${s.headingText}`}>
                    {selectedCustomer.ordersCount}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-2.5 ${
                    isLight ? "border-slate-200 bg-slate-50/80" : "border-white/[0.08] bg-black/25"
                  }`}
                >
                  <div className={`text-[10px] ${s.mutedText}`}>First Visit</div>
                  <div className={`font-bold mt-0.5 ${s.bodyText}`}>
                    {formatShortDate(selectedCustomer.firstVisitAt)}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-2.5 ${
                    isLight ? "border-slate-200 bg-slate-50/80" : "border-white/[0.08] bg-black/25"
                  }`}
                >
                  <div className={`text-[10px] ${s.mutedText}`}>Last Visit</div>
                  <div className={`font-bold mt-0.5 ${s.bodyText}`}>
                    {formatShortDate(selectedCustomer.lastVisitAt)}
                  </div>
                </div>
              </div>

              {/* 6-Day Check-In & Scratch Rewards Status */}
              <div
                className={`rounded-2xl border p-3.5 space-y-2.5 ${
                  isLight
                    ? "border-amber-200 bg-amber-50/60"
                    : "border-amber-400/25 bg-amber-500/10"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Ticket className="h-4 w-4 text-amber-500" />
                    <span className={`text-xs font-extrabold ${s.headingText}`}>
                      Check-In Club: {selectedCustomer.checkInsCount ?? 0} / 6 Days
                    </span>
                    <span className={`text-[11px] ${s.mutedText}`}>
                      ({selectedCustomer.totalCheckIns ?? 0} lifetime check-ins •{" "}
                      {selectedCustomer.redeemedRewardsCount ?? 0} free prizes claimed)
                    </span>
                  </div>
                  {selectedCustomer.activeReward ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        isLight
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-emerald-500/20 text-emerald-200"
                      }`}
                    >
                      <Gift className="h-3 w-3" />
                      Active Won Dish: {selectedCustomer.activeReward.wonItemName} (Unclaimed)
                    </span>
                  ) : selectedCustomer.eligibleToScratch ? (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        isLight
                          ? "bg-amber-200 text-amber-900"
                          : "bg-amber-400/25 text-amber-200"
                      }`}
                    >
                      ✨ Scratch Card Ready on Next Scan
                    </span>
                  ) : selectedCustomer.pendingNextDay ? (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isLight ? "bg-sky-100 text-sky-800" : "bg-cyan-500/20 text-cyan-200"
                      }`}
                    >
                      6/6 Done • Card Unlocks Tomorrow
                    </span>
                  ) : null}
                </div>

                {selectedCustomer.recentRewards && selectedCustomer.recentRewards.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedCustomer.recentRewards.map((rw) => (
                      <span
                        key={rw.id}
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
                          rw.status === "REDEEMED"
                            ? isLight
                              ? "border-emerald-200 bg-white text-emerald-700"
                              : "border-emerald-400/30 bg-black/25 text-emerald-300"
                            : isLight
                            ? "border-amber-300 bg-white text-amber-800"
                            : "border-amber-400/35 bg-black/25 text-amber-200"
                        }`}
                      >
                        🎁 {rw.wonItemName} (₹{Math.round(rw.wonItemPrice)}) •{" "}
                        {rw.status === "REDEEMED" ? "Claimed Free" : "Ready"}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {selectedCustomer.favoriteDishes.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className={`text-[11px] font-bold uppercase tracking-wider ${s.mutedText}`}
                  >
                    Most Ordered Dishes
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCustomer.favoriteDishes.map((d) => (
                      <span
                        key={d.name}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${t.badgeCls}`}
                      >
                        {d.name} × {d.count}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Visit & Order History Timeline */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div
                    className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${s.mutedText}`}
                  >
                    <Receipt className="h-3.5 w-3.5" style={{ color: t.accentHex }} />
                    <span>Complete Order &amp; Visit History ({selectedCustomer.sessions.length})</span>
                  </div>
                </div>

                <div className={`space-y-3.5 max-h-[420px] overflow-y-auto pr-1 ${s.scrollCls}`}>
                  {selectedCustomer.sessions.map((sess) => (
                    <div
                      key={sess.sessionId}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isLight
                          ? "border-slate-200 bg-slate-50/75"
                          : "border-white/[0.09] bg-black/30"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-sm font-extrabold ${s.headingText}`}>
                            Table {sess.tableNumber ?? "?"}
                            {sess.tableArea ? ` (${sess.tableArea})` : ""}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${t.badgeCls}`}
                          >
                            {sess.status.replaceAll("_", " ")}
                          </span>
                          {sess.paymentMethod && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                isLight
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                              }`}
                            >
                              {sess.paymentMethod} • {sess.paymentStatus}
                            </span>
                          )}
                          {sess.appliedOfferCode && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                isLight
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                              }`}
                            >
                              Offer: {sess.appliedOfferCode}
                            </span>
                          )}
                          {sess.rating !== null && (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${
                                isLight ? "text-amber-700" : "text-amber-300"
                              }`}
                            >
                              <Star className="h-3 w-3 fill-current" />
                              {sess.rating}/5
                            </span>
                          )}
                        </div>

                        <div className="text-right">
                          <div className={`text-sm font-black tabular-nums ${s.headingText}`}>
                            {formatINR(sess.total)}
                          </div>
                          <div className={`text-[10px] flex items-center gap-1 justify-end ${s.mutedText}`}>
                            <Calendar className="h-2.5 w-2.5" />
                            <span>{formatShortDate(sess.startedAt)}</span>
                            <span>• {formatTime(sess.startedAt)}</span>
                          </div>
                        </div>
                      </div>

                      {sess.orders.length === 0 ? (
                        <div
                          className={`rounded-xl border border-dashed px-3 py-2 text-xs ${
                            isLight
                              ? "border-slate-300 text-slate-500"
                              : "border-white/10 text-slate-400"
                          }`}
                        >
                          Registered at table — no orders placed in this session yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {sess.orders.map((ord) => (
                            <div
                              key={ord.id}
                              className={`rounded-xl border p-3 space-y-2 ${
                                isLight
                                  ? "border-slate-200/90 bg-white"
                                  : "border-white/[0.08] bg-white/[0.03]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2">
                                  <span className={`font-bold ${s.headingText}`}>
                                    Order Round #{ord.roundNumber}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] ${s.mutedText}`}
                                  >
                                    <Clock className="h-2.5 w-2.5" />
                                    {formatTime(ord.createdAt)}
                                  </span>
                                </div>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${orderPillCls(
                                    ord.status
                                  )}`}
                                >
                                  {ord.status}
                                </span>
                              </div>

                              <div className="space-y-1">
                                {ord.items.map((it) => (
                                  <div
                                    key={it.id}
                                    className="flex items-start justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <span
                                        className={`inline-block h-2 w-2 rounded-full mr-1.5 ${
                                          it.isVeg ? "bg-emerald-500" : "bg-rose-500"
                                        }`}
                                      />
                                      <span className={`font-semibold ${s.bodyText}`}>
                                        {it.quantity}× {it.itemName}
                                      </span>
                                      {it.variantName && (
                                        <span className={`text-[11px] ml-1 ${s.mutedText}`}>
                                          ({it.variantName})
                                        </span>
                                      )}
                                      {it.note && (
                                        <div
                                          className={`text-[10px] pl-3.5 ${
                                            isLight ? "text-amber-700" : "text-amber-300"
                                          }`}
                                        >
                                          Note: {it.note}
                                        </div>
                                      )}
                                    </div>
                                    <span
                                      className={`shrink-0 font-semibold tabular-nums ${s.bodyText}`}
                                    >
                                      {formatINR(it.lineTotal)}
                                    </span>
                                  </div>
                                ))}
                              </div>

                              {ord.notes && (
                                <div className={`text-[11px] italic ${s.mutedText}`}>
                                  Kitchen note: {ord.notes}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
