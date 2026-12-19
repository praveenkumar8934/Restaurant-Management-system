"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Download, Star, TrendingUp, Wallet, Clock, Activity } from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";
import { formatINR, formatTime } from "@/lib/format";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface ReportsData {
  summary: {
    days: number;
    totalRevenue: number;
    onlineTotal: number;
    cashTotal: number;
    totalTax: number;
    paidSessionsCount: number;
    ordersCount: number;
    averageOrderValue: number;
    avgRating: number;
    feedbackCount: number;
    googleReviewClicks: number;
    avgWaiterResponseSec: number;
  };
  topSellingItems: Array<{ name: string; qty: number; revenue: number }>;
  lowSellingItems: Array<{ name: string; qty: number; revenue: number }>;
  hourlyDistribution: Array<{ hour: number; orders: number }>;
  recentFeedbacks: Array<{
    id: string;
    rating: number;
    comment: string;
    googleReviewClicked: boolean;
    createdAt: string;
    table?: { number: number };
  }>;
  activityLogs: Array<{
    id: string;
    userName: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
}

export function ReportsTab({
  token,
  mode = "dark",
  theme,
}: {
  token: string;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [days, setDays] = useState(7);
  const [data, setData] = useState<ReportsData | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const res = await apiFetch<ReportsData>(`/api/manager/reports?days=${days}`, { token });
    setData(res);
  }, [token, days]);

  useEffect(() => {
    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load analytics");
    });
  }, [load]);

  const exportCsv = async () => {
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/manager/reports/export.csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "restaurant-settlement-report.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "CSV export failed");
    }
  };

  if (error && !data) {
    return (
      <div
        className={`rounded-2xl border p-6 text-center text-xs font-semibold ${
          isLight
            ? "border-rose-300 bg-rose-50 text-rose-800"
            : "border-rose-400/35 bg-rose-500/15 text-rose-200"
        }`}
      >
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className={`p-10 text-center text-xs font-semibold uppercase tracking-widest ${s.mutedText}`}
      >
        Loading shift analytics…
      </div>
    );
  }

  const maxHourOrders = Math.max(1, ...data.hourlyDistribution.map((h) => h.orders));

  return (
    <div className="space-y-6">
      {error && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            isLight
              ? "border-rose-300 bg-rose-50 text-rose-800"
              : "border-rose-400/35 bg-rose-500/15 text-rose-200"
          }`}
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                days === d ? t.activeNavCls : s.ghostBtn
              }`}
            >
              {d === 1 ? "Today (24h)" : `Last ${d} Days`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${s.ghostBtn}`}
        >
          <Download className="h-4 w-4" style={{ color: t.accentHex }} />
          <span>Export Settlement CSV</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`${s.tile} p-5`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            <span>Total Settled Revenue</span>
          </div>
          <div className={`mt-2 text-2xl font-black ${s.headingText}`}>
            {formatINR(data.summary.totalRevenue)}
          </div>
          <div className={`text-[11px] mt-1 ${s.mutedText}`}>
            {data.summary.paidSessionsCount} paid tables • AOV{" "}
            {formatINR(data.summary.averageOrderValue)}
          </div>
        </div>

        <div className={`${s.tile} p-5`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <Wallet className="h-4 w-4" style={{ color: t.accentHex }} />
            <span>Online vs Cash Split</span>
          </div>
          <div className={`mt-2 text-lg font-extrabold ${s.headingText}`}>
            Online: {formatINR(data.summary.onlineTotal)}
          </div>
          <div className={`text-xs font-semibold mt-0.5 ${s.bodyText}`}>
            Cash: {formatINR(data.summary.cashTotal)} • GST: {formatINR(data.summary.totalTax)}
          </div>
        </div>

        <div className={`${s.tile} p-5`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <Star className="h-4 w-4 text-amber-500" />
            <span>Dining Rating &amp; Reviews</span>
          </div>
          <div className={`mt-2 text-2xl font-black ${s.headingText}`}>
            {data.summary.avgRating || "—"} / 5
          </div>
          <div className={`text-[11px] mt-1 ${s.mutedText}`}>
            {data.summary.feedbackCount} ratings • {data.summary.googleReviewClicks} Google clicks
          </div>
        </div>

        <div className={`${s.tile} p-5`}>
          <div className={`flex items-center gap-2 text-xs font-semibold ${s.mutedText}`}>
            <Clock className="h-4 w-4 text-violet-500" />
            <span>Waiter Response Time</span>
          </div>
          <div className={`mt-2 text-2xl font-black ${s.headingText}`}>
            {data.summary.avgWaiterResponseSec}s
          </div>
          <div className={`text-[11px] mt-1 ${s.mutedText}`}>
            {data.summary.ordersCount} total kitchen rounds
          </div>
        </div>
      </div>

      {/* Top Selling & Peak Hours */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${s.tile} p-5 space-y-3`}>
          <h3 className={`text-sm font-extrabold ${s.headingText}`}>Top Selling Dishes</h3>
          {data.topSellingItems.length === 0 ? (
            <p className={`text-xs ${s.mutedText}`}>No orders recorded in this window yet.</p>
          ) : (
            <div className="space-y-2">
              {data.topSellingItems.map((it) => (
                <div
                  key={it.name}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    isLight
                      ? "border-slate-200 bg-slate-50/80"
                      : "border-white/[0.06] bg-white/[0.03]"
                  }`}
                >
                  <span className={`font-semibold ${s.headingText}`}>{it.name}</span>
                  <span className={s.bodyText}>
                    {it.qty} sold •{" "}
                    <strong style={{ color: t.accentHex }}>{formatINR(it.revenue)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${s.tile} p-5 space-y-3`}>
          <h3 className={`text-sm font-extrabold ${s.headingText}`}>Peak Hours Heatmap</h3>
          <div className="flex items-end gap-1 h-28 pt-2">
            {data.hourlyDistribution.map((h) => (
              <div key={h.hour} className="flex-1 flex flex-col items-center gap-1">
                <div
                  title={`${h.hour}:00 — ${h.orders} orders`}
                  style={{
                    height: `${Math.max(8, (h.orders / maxHourOrders) * 100)}%`,
                    background:
                      h.orders > 0
                        ? `linear-gradient(to top, ${t.accentHex}, ${t.secondaryHex})`
                        : isLight
                          ? "rgba(15,23,42,0.08)"
                          : "rgba(255,255,255,0.08)",
                  }}
                  className="w-full rounded-t transition"
                />
                {h.hour % 4 === 0 && (
                  <span className={`text-[9px] ${s.mutedText}`}>{h.hour}h</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Private Feedback & Audit Log */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${s.tile} p-5 space-y-3`}>
          <h3 className={`text-sm font-extrabold ${s.headingText}`}>Customer Feedback</h3>
          {data.recentFeedbacks.length === 0 ? (
            <p className={`text-xs ${s.mutedText}`}>No feedback submitted yet.</p>
          ) : (
            <div className={`space-y-2.5 max-h-60 overflow-y-auto pr-1 ${s.scrollCls}`}>
              {data.recentFeedbacks.map((f) => (
                <div
                  key={f.id}
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    isLight
                      ? "border-slate-200 bg-slate-50/80"
                      : "border-white/[0.07] bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-bold ${isLight ? "text-amber-700" : "text-amber-200"}`}
                    >
                      Table {f.table?.number || "?"} • {"★".repeat(f.rating)}
                    </span>
                    <span className={s.mutedText}>{formatTime(f.createdAt)}</span>
                  </div>
                  {f.comment && <p className={s.bodyText}>{f.comment}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${s.tile} p-5 space-y-3`}>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4" style={{ color: t.accentHex }} />
            <h3 className={`text-sm font-extrabold ${s.headingText}`}>Staff Activity Log</h3>
          </div>
          <div className={`space-y-2 max-h-60 overflow-y-auto pr-1 ${s.scrollCls}`}>
            {data.activityLogs.map((log) => (
              <div
                key={log.id}
                className={`flex items-center justify-between border-b pb-1.5 text-xs ${s.divider}`}
              >
                <div>
                  <span className={`font-bold ${s.headingText}`}>{log.userName}</span>{" "}
                  <span className={s.mutedText}>{log.action}</span>
                </div>
                <span className={`text-[11px] ${s.subtleText}`}>{formatTime(log.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
