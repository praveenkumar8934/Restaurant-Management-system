"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Download, Star, TrendingUp, Wallet, Clock, Activity } from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";
import { formatINR, formatTime } from "@/lib/format";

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

export function ReportsTab({ token }: { token: string }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<ReportsData | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<ReportsData>(`/api/manager/reports?days=${days}`, { token });
    setData(res);
  }, [token, days]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const exportCsv = async () => {
    const res = await fetch(`${API_URL}/api/manager/reports/export.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "restaurant-settlement-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!data) {
    return <div className="p-8 text-center text-sm text-stone-500">Loading analytics...</div>;
  }

  const maxHourOrders = Math.max(1, ...data.hourlyDistribution.map((h) => h.orders));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                days === d
                  ? "bg-stone-900 text-white"
                  : "border border-stone-200 bg-white text-stone-700"
              }`}
            >
              {d === 1 ? "Today (24h)" : `Last ${d} Days`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 hover:bg-stone-50"
        >
          <Download className="h-4 w-4" />
          <span>Export Settlement CSV</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-500">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <span>Total Settled Revenue</span>
          </div>
          <div className="mt-2 text-2xl font-black text-stone-900">
            {formatINR(data.summary.totalRevenue)}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            {data.summary.paidSessionsCount} paid tables • AOV {formatINR(data.summary.averageOrderValue)}
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-500">
            <Wallet className="h-4 w-4 text-orange-600" />
            <span>Online vs Cash Split</span>
          </div>
          <div className="mt-2 text-lg font-extrabold text-stone-900">
            Online: {formatINR(data.summary.onlineTotal)}
          </div>
          <div className="text-xs font-semibold text-stone-600">
            Cash: {formatINR(data.summary.cashTotal)} • GST: {formatINR(data.summary.totalTax)}
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-500">
            <Star className="h-4 w-4 text-amber-500" />
            <span>Dining Rating &amp; Reviews</span>
          </div>
          <div className="mt-2 text-2xl font-black text-stone-900">
            {data.summary.avgRating || "—"} / 5
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            {data.summary.feedbackCount} ratings • {data.summary.googleReviewClicks} Google clicks
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-500">
            <Clock className="h-4 w-4 text-sky-600" />
            <span>Waiter Response Time</span>
          </div>
          <div className="mt-2 text-2xl font-black text-stone-900">
            {data.summary.avgWaiterResponseSec}s
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            {data.summary.ordersCount} total kitchen rounds
          </div>
        </div>
      </div>

      {/* Top Selling & Peak Hours */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-stone-900">Top Selling Dishes</h3>
          {data.topSellingItems.length === 0 ? (
            <p className="text-xs text-stone-400">No orders recorded in this window yet.</p>
          ) : (
            <div className="space-y-2">
              {data.topSellingItems.map((it) => (
                <div key={it.name} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-800">{it.name}</span>
                  <span className="text-stone-600">
                    {it.qty} sold • <strong>{formatINR(it.revenue)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-stone-900">Peak Hours Heatmap</h3>
          <div className="flex items-end gap-1 h-28 pt-2">
            {data.hourlyDistribution.map((h) => (
              <div key={h.hour} className="flex-1 flex flex-col items-center gap-1">
                <div
                  title={`${h.hour}:00 — ${h.orders} orders`}
                  style={{ height: `${Math.max(8, (h.orders / maxHourOrders) * 100)}%` }}
                  className={`w-full rounded-t ${
                    h.orders > 0 ? "bg-orange-600" : "bg-stone-100"
                  }`}
                />
                {h.hour % 4 === 0 && (
                  <span className="text-[9px] text-stone-400">{h.hour}h</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Private Feedback & Audit Log */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-stone-900">Customer Feedback</h3>
          {data.recentFeedbacks.length === 0 ? (
            <p className="text-xs text-stone-400">No feedback submitted yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto">
              {data.recentFeedbacks.map((f) => (
                <div key={f.id} className="rounded-xl bg-stone-50 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900">
                      Table {f.table?.number || "?"} • {"★".repeat(f.rating)}
                    </span>
                    <span className="text-stone-400">{formatTime(f.createdAt)}</span>
                  </div>
                  {f.comment && <p className="text-stone-600">{f.comment}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-orange-700" />
            <h3 className="text-sm font-extrabold text-stone-900">Staff Activity Log</h3>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {data.activityLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between border-b border-stone-100 pb-1.5 text-xs"
              >
                <div>
                  <span className="font-bold text-stone-800">{log.userName}</span>{" "}
                  <span className="text-stone-500">{log.action}</span>
                </div>
                <span className="text-[11px] text-stone-400">{formatTime(log.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
