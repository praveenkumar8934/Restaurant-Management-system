"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Gift,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Ticket,
  ToggleLeft,
  ToggleRight,
  Users,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { MenuItem } from "@/lib/types";
import { VegMarker } from "@/components/customer/VegMarker";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface ScratchConfig {
  enabled: boolean;
  requiredCheckIns: number;
  nextDayOnly: boolean;
  prizeItemIds: string[];
}

interface ScratchRewardRow {
  id: string;
  customerKey: string;
  customerName: string;
  customerPhone: string;
  wonMenuItemId: string | null;
  wonItemName: string;
  wonItemPrice: number;
  wonItemIsVeg: boolean;
  status: "SCRATCHED" | "REDEEMED" | "CANCELLED" | string;
  unlockedAfterDate: string;
  scratchedAt: string;
  redeemedAt: string | null;
}

interface CollectorProgressRow {
  customerKey: string;
  customerName: string;
  customerPhone: string;
  unconsumedCount: number;
  totalCheckIns: number;
  lastCheckInDate: string;
  readyToScratch: boolean;
  hasActiveCard: boolean;
}

interface ScratchDashboardResponse {
  config: ScratchConfig;
  stats: {
    totalCheckIns: number;
    activeCollectorsCount: number;
    readyToScratchCount: number;
    activeRewardsCount: number;
    redeemedRewardsCount: number;
    totalFreeValueGiven: number;
  };
  rewards: ScratchRewardRow[];
  customersProgress: CollectorProgressRow[];
}

interface ScratchCardsTabProps {
  token: string;
  menuItems: MenuItem[];
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

export function ScratchCardsTab({
  token,
  menuItems,
  mode = "dark",
  theme,
}: ScratchCardsTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [granting, setGranting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [enabled, setEnabled] = useState(true);
  const [requiredCheckIns, setRequiredCheckIns] = useState("6");
  const [nextDayOnly, setNextDayOnly] = useState(true);
  const [prizeItemIds, setPrizeItemIds] = useState<string[]>([]);
  const [dishSearch, setDishSearch] = useState("");

  const [stats, setStats] = useState<ScratchDashboardResponse["stats"]>({
    totalCheckIns: 0,
    activeCollectorsCount: 0,
    readyToScratchCount: 0,
    activeRewardsCount: 0,
    redeemedRewardsCount: 0,
    totalFreeValueGiven: 0,
  });
  const [rewards, setRewards] = useState<ScratchRewardRow[]>([]);
  const [collectors, setCollectors] = useState<CollectorProgressRow[]>([]);

  const [rewardFilter, setRewardFilter] = useState<"ALL" | "SCRATCHED" | "REDEEMED" | "CANCELLED">(
    "ALL"
  );
  const [rewardQuery, setRewardQuery] = useState("");

  // Grant bonus card form
  const [grantPhone, setGrantPhone] = useState("");
  const [grantName, setGrantName] = useState("");
  const [grantItemId, setGrantItemId] = useState("");

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const loadData = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch<ScratchDashboardResponse>("/api/manager/scratch-cards", {
        token,
      });
      setEnabled(res.config.enabled);
      setRequiredCheckIns(String(res.config.requiredCheckIns));
      setNextDayOnly(res.config.nextDayOnly);
      setPrizeItemIds(res.config.prizeItemIds || []);
      setStats(res.stats);
      setRewards(res.rewards);
      setCollectors(res.customersProgress);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load scratch card data");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    setError("");
    try {
      const targetNum = Math.min(30, Math.max(1, Number(requiredCheckIns) || 6));
      await apiFetch("/api/manager/scratch-cards/config", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          enabled,
          requiredCheckIns: targetNum,
          nextDayOnly,
          prizeItemIds,
        }),
      });
      setRequiredCheckIns(String(targetNum));
      flashNotice("Scratch card rules saved!");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save scratch card settings");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleGrantBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantPhone.trim()) return;
    setGranting(true);
    setError("");
    try {
      const res = await apiFetch<{ reward: ScratchRewardRow }>("/api/manager/scratch-cards/grant", {
        method: "POST",
        token,
        body: JSON.stringify({
          phone: grantPhone.trim(),
          customerName: grantName.trim() || undefined,
          menuItemId: grantItemId || undefined,
        }),
      });
      setRewards((prev) => [res.reward, ...prev]);
      setStats((prev) => ({
        ...prev,
        activeRewardsCount: prev.activeRewardsCount + 1,
      }));
      setGrantPhone("");
      setGrantName("");
      setGrantItemId("");
      flashNotice(`Bonus card issued (${res.reward.wonItemName})!`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not issue bonus scratch card");
    } finally {
      setGranting(false);
    }
  };

  const handleRewardStatus = async (
    rewardId: string,
    nextStatus: "REDEEMED" | "CANCELLED"
  ) => {
    const prevSnapshot = rewards;
    // Instant optimistic update
    setRewards((curr) =>
      curr.map((r) =>
        r.id === rewardId
          ? {
              ...r,
              status: nextStatus,
              redeemedAt: nextStatus === "REDEEMED" ? new Date().toISOString() : r.redeemedAt,
            }
          : r
      )
    );
    try {
      await apiFetch(`/api/manager/scratch-cards/${rewardId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      flashNotice(
        nextStatus === "REDEEMED" ? "Marked scratch reward as claimed" : "Scratch reward voided"
      );
    } catch (err: unknown) {
      setRewards(prevSnapshot);
      setError(err instanceof Error ? err.message : "Could not update scratch reward");
    }
  };

  const togglePrizeDish = (itemId: string) => {
    setPrizeItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const filteredDishes = useMemo(() => {
    const q = dishSearch.trim().toLowerCase();
    return q ? menuItems.filter((m) => m.name.toLowerCase().includes(q)) : menuItems;
  }, [menuItems, dishSearch]);

  const filteredRewards = useMemo(() => {
    const q = rewardQuery.trim().toLowerCase();
    return rewards.filter((r) => {
      if (rewardFilter !== "ALL" && r.status !== rewardFilter) return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.wonItemName.toLowerCase().includes(q)
      );
    });
  }, [rewards, rewardFilter, rewardQuery]);

  const subtleCardBg = isLight
    ? "border-slate-200 bg-slate-50/80"
    : "border-white/[0.08] bg-black/25";

  const statusBadgeCls = (status: string) => {
    if (status === "REDEEMED") {
      return isLight
        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
        : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200";
    }
    if (status === "CANCELLED") {
      return isLight
        ? "border-rose-300 bg-rose-50 text-rose-800"
        : "border-rose-400/35 bg-rose-500/15 text-rose-200";
    }
    return isLight
      ? "border-amber-300 bg-amber-50 text-amber-800"
      : "border-amber-400/35 bg-amber-500/20 text-amber-200";
  };

  if (loading) {
    return (
      <div className={`p-10 flex flex-col items-center justify-center gap-3 ${s.mutedText}`}>
        <Sparkles className="h-5 w-5 animate-pulse" style={{ color: t.accentHex }} />
        <span className="text-xs font-semibold uppercase tracking-widest">
          Loading Scratch Card Manager…
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={`text-lg font-extrabold flex items-center gap-2 ${s.headingText}`}>
            <Ticket className="h-5 w-5 text-amber-500" />
            <span>Scratch Cards &amp; Check-In Rewards</span>
          </h2>
          <p className={`text-xs ${s.mutedText}`}>
            Control check-in targets, pick free prize dishes, issue VIP bonus cards, and track redemptions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadData()}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${s.ghostBtn}`}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            isLight
              ? "border-rose-300 bg-rose-50 text-rose-800"
              : "border-rose-400/35 bg-rose-500/15 text-rose-200"
          }`}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
            isLight
              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
              : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{notice}</span>
        </div>
      )}

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`${s.tile} p-4`}>
          <div className={`text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}>
            Ready / Active Cards
          </div>
          <div className="mt-1 text-2xl font-black tabular-nums" style={{ color: t.accentHex }}>
            {stats.activeRewardsCount + stats.readyToScratchCount}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>
            {stats.activeRewardsCount} scratched • {stats.readyToScratchCount} unlocked
          </div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}>
            Free Dishes Claimed
          </div>
          <div
            className={`mt-1 text-2xl font-black tabular-nums ${
              isLight ? "text-emerald-700" : "text-emerald-300"
            }`}
          >
            {stats.redeemedRewardsCount}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Delivered at ₹0</div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}>
            Total Check-Ins
          </div>
          <div className={`mt-1 text-2xl font-black tabular-nums ${s.headingText}`}>
            {stats.totalCheckIns}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>
            {stats.activeCollectorsCount} guests collecting
          </div>
        </div>

        <div className={`${s.tile} p-4`}>
          <div className={`text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}>
            Free Food Gifted
          </div>
          <div className={`mt-1 text-2xl font-black tabular-nums ${s.headingText}`}>
            {formatINR(stats.totalFreeValueGiven)}
          </div>
          <div className={`text-[11px] mt-0.5 ${s.mutedText}`}>Total menu value awarded</div>
        </div>
      </div>

      {/* Rules + Bonus Grant Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Program Rules & Prize Pool */}
        <form onSubmit={handleSaveConfig} className={`${s.tile} lg:col-span-7 p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                Program Rules &amp; Prize Dish Pool
              </h3>
              <p className={`text-[11px] ${s.mutedText}`}>
                Choose how many daily check-ins unlock a card and which dishes can be won for free.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                enabled
                  ? isLight
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : isLight
                  ? "border-slate-300 bg-slate-100 text-slate-600"
                  : "border-white/15 bg-white/5 text-slate-400"
              }`}
            >
              {enabled ? <ToggleRight className="h-4 w-4" /> : <ToggleLeft className="h-4 w-4" />}
              <span>{enabled ? "Program Active" : "Paused"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className={`font-bold ${s.bodyText}`}>Check-Ins Needed for Card</span>
              <input
                type="number"
                min={1}
                max={30}
                value={requiredCheckIns}
                onChange={(e) => setRequiredCheckIns(e.target.value)}
                className={s.input}
              />
            </label>

            <div className="space-y-1 text-xs">
              <span className={`font-bold block ${s.bodyText}`}>Unlock Timing</span>
              <button
                type="button"
                onClick={() => setNextDayOnly((v) => !v)}
                className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${subtleCardBg} ${s.bodyText}`}
              >
                <span>{nextDayOnly ? "Next-Day Scan Unlock" : "Unlock Same Day"}</span>
                {nextDayOnly ? (
                  <ToggleRight className="h-4 w-4 text-amber-500" />
                ) : (
                  <ToggleLeft className="h-4 w-4 opacity-50" />
                )}
              </button>
            </div>
          </div>

          {/* Prize Pool Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-xs font-bold ${s.bodyText}`}>
                Eligible Free Prize Dishes (
                {prizeItemIds.length === 0
                  ? `All ${menuItems.length} available dishes`
                  : `${prizeItemIds.length} selected`}
                )
              </span>
              {prizeItemIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPrizeItemIds([])}
                  className="text-[11px] font-bold hover:underline"
                  style={{ color: t.accentHex }}
                >
                  Reset to All Dishes
                </button>
              )}
            </div>

            <div className="relative">
              <Search className={`absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 ${s.mutedText}`} />
              <input
                type="search"
                value={dishSearch}
                onChange={(e) => setDishSearch(e.target.value)}
                placeholder="Search menu dishes to include as scratch card prizes..."
                className={`${s.input} pl-9 text-xs`}
              />
            </div>

            <div className={`max-h-48 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-xl border ${subtleCardBg} ${s.scrollCls}`}>
              {filteredDishes.map((item) => {
                const selected = prizeItemIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => togglePrizeDish(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? theme?.activeNavCls || "border-amber-500 bg-amber-500/20 text-amber-200"
                        : isLight
                        ? "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                        : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <VegMarker isVeg={item.isVeg} />
                    <span>{item.name}</span>
                    <span className="opacity-70">₹{Math.round(item.price)}</span>
                  </button>
                );
              })}
              {filteredDishes.length === 0 && (
                <span className={`text-xs p-2 ${s.mutedText}`}>No matching dishes found.</span>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingCfg}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${t.ctaCls}`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingCfg ? "Saving…" : "Save Scratch Card Rules"}</span>
            </button>
          </div>
        </form>

        {/* Right: Issue Bonus Scratch Card + Active Collectors */}
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={handleGrantBonus} className={`${s.tile} p-5 space-y-3`}>
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-amber-500" />
              <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                Issue Bonus Scratch Card
              </h3>
            </div>
            <p className={`text-[11px] ${s.mutedText}`}>
              Gift a free scratch reward directly to a guest mobile number (e.g. birthday or VIP).
            </p>

            <input
              type="tel"
              required
              value={grantPhone}
              onChange={(e) => setGrantPhone(e.target.value)}
              placeholder="Customer Mobile Number (10 digits) *"
              className={`${s.input} text-xs`}
            />
            <input
              type="text"
              value={grantName}
              onChange={(e) => setGrantName(e.target.value)}
              placeholder="Guest Name (optional)"
              className={`${s.input} text-xs`}
            />
            <select
              value={grantItemId}
              onChange={(e) => setGrantItemId(e.target.value)}
              className={`${s.input} text-xs`}
            >
              <option value="">Random dish from prize pool</option>
              {menuItems.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (₹{Math.round(m.price)})
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={granting}
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${t.ctaCls}`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{granting ? "Issuing Card…" : "Send Bonus Scratch Card"}</span>
            </button>
          </form>

          {/* Active Check-In Collectors */}
          <div className={`${s.tile} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4" style={{ color: t.accentHex }} />
                <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                  Check-In Progress ({collectors.length})
                </h3>
              </div>
              <Award className="h-4 w-4 text-amber-500" />
            </div>

            <div className={`max-h-52 overflow-y-auto space-y-2 pr-1 ${s.scrollCls}`}>
              {collectors.slice(0, 15).map((c) => (
                <div
                  key={c.customerKey}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${subtleCardBg}`}
                >
                  <div className="min-w-0">
                    <div className={`truncate font-bold ${s.headingText}`}>{c.customerName}</div>
                    <div className={`truncate text-[10px] ${s.mutedText}`}>
                      {c.customerPhone} • Last: {c.lastCheckInDate}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                        c.readyToScratch || c.hasActiveCard
                          ? isLight
                            ? "border-amber-300 bg-amber-100 text-amber-900"
                            : "border-amber-400/40 bg-amber-500/20 text-amber-200"
                          : isLight
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                      }`}
                    >
                      {c.hasActiveCard
                        ? "Card Active"
                        : c.readyToScratch
                        ? "Unlocked!"
                        : `${c.unconsumedCount}/${requiredCheckIns} Days`}
                    </span>
                  </div>
                </div>
              ))}
              {collectors.length === 0 && (
                <div className={`text-xs py-4 text-center ${s.mutedText}`}>
                  No customer check-ins recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Issued & Claimed Scratch Cards History */}
      <div className={`${s.tile} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className={`text-sm font-extrabold ${s.headingText}`}>
            Issued &amp; Redeemed Scratch Cards ({filteredRewards.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className={`absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 ${s.mutedText}`} />
              <input
                type="search"
                value={rewardQuery}
                onChange={(e) => setRewardQuery(e.target.value)}
                placeholder="Search guest or dish…"
                className={`${s.input} pl-8 py-1.5 text-xs w-48`}
              />
            </div>

            {(["ALL", "SCRATCHED", "REDEEMED", "CANCELLED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setRewardFilter(st)}
                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  rewardFilter === st ? t.activeNavCls : s.ghostBtn
                }`}
              >
                {st === "ALL"
                  ? "All"
                  : st === "SCRATCHED"
                  ? "Ready"
                  : st === "REDEEMED"
                  ? "Claimed"
                  : "Voided"}
              </button>
            ))}
          </div>
        </div>

        {filteredRewards.length === 0 ? (
          <div className={`rounded-xl border border-dashed p-8 text-center text-xs ${s.mutedText}`}>
            No scratch cards match this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRewards.map((rw) => (
              <div
                key={rw.id}
                className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 ${subtleCardBg}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <VegMarker isVeg={rw.wonItemIsVeg} />
                    <span className={`truncate text-sm font-extrabold ${s.headingText}`}>
                      {rw.wonItemName}
                    </span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${t.badgeCls}`}>
                      ₹{Math.round(rw.wonItemPrice)} → ₹0
                    </span>
                  </div>
                  <div className={`text-xs font-semibold ${s.bodyText}`}>
                    {rw.customerName} • <span className={s.mutedText}>{rw.customerPhone}</span>
                  </div>
                  <div className={`text-[10px] ${s.mutedText}`}>
                    Unlocked: {new Date(rw.scratchedAt).toLocaleDateString("en-IN")}
                    {rw.redeemedAt
                      ? ` • Claimed: ${new Date(rw.redeemedAt).toLocaleDateString("en-IN")}`
                      : ""}
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-end gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${statusBadgeCls(
                      rw.status
                    )}`}
                  >
                    {rw.status === "SCRATCHED"
                      ? "READY TO CLAIM"
                      : rw.status === "REDEEMED"
                      ? "CLAIMED FREE"
                      : "VOIDED"}
                  </span>

                  {rw.status === "SCRATCHED" && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRewardStatus(rw.id, "REDEEMED")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700 transition"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Claim
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRewardStatus(rw.id, "CANCELLED")}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600/90 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-700 transition"
                      >
                        <XCircle className="h-3 w-3" />
                        Void
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
