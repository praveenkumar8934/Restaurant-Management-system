"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import {
  ChefHat,
  Volume2,
  VolumeX,
  WifiOff,
  CheckCircle2,
  Clock,
  Flame,
  LayoutDashboard,
  RefreshCw,
} from "lucide-react";
import { apiFetch, SOCKET_URL } from "@/lib/api";
import { formatElapsed, formatTime, getElapsedMinutes } from "@/lib/format";
import { playAlertChime } from "@/lib/sound";
import { Order, RestaurantInfo, StaffUser } from "@/lib/types";
import { VegMarker } from "@/components/customer/VegMarker";

export default function KitchenDisplayPage() {
  const router = useRouter();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [token, setToken] = useState("");
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [connected, setConnected] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [showReady, setShowReady] = useState(true);

  const loadOrders = useCallback(async (authToken: string) => {
    const data = await apiFetch<{ restaurant: RestaurantInfo; orders: Order[] }>(
      "/api/manager/bootstrap",
      { token: authToken }
    );
    setRestaurant(data.restaurant);
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    const t = localStorage.getItem("naveen_staff_token");
    const u = localStorage.getItem("naveen_staff_user");
    if (!t || !u) {
      router.push("/manager/login");
      return;
    }
    setToken(t);
    setUser(JSON.parse(u) as StaffUser);
    loadOrders(t).catch(() => router.push("/manager/login"));
  }, [router, loadOrders]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    const socket: Socket = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
    });

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join:staff", { token, restaurantId: user.restaurantId, view: "kds" });
    });
    socket.on("disconnect", () => setConnected(false));

    socket.on("order:created", (newOrder: Order) => {
      if (soundEnabled) playAlertChime("order");
      setOrders((prev) => {
        if (prev.some((o) => o.id === newOrder.id)) return prev;
        return [newOrder, ...prev];
      });
    });

    socket.on("order:updated", (updated: Order) => {
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    });

    const poll = setInterval(() => {
      loadOrders(token).catch(() => {});
    }, 10000);

    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [token, user, soundEnabled, loadOrders]);

  const updateStatus = async (
    orderId: string,
    status: string,
    estimatedPrepMinutes?: number
  ) => {
    const res = await apiFetch<{ order: Order }>(`/api/manager/orders/${orderId}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        status,
        ...(estimatedPrepMinutes !== undefined ? { estimatedPrepMinutes } : {}),
      }),
    });
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
  };

  // Active KDS tickets sorted oldest-first (FIFO kitchen queue)
  const activeTickets = orders
    .filter((o) =>
      showReady
        ? ["RECEIVED", "ACCEPTED", "PREPARING", "READY"].includes(o.status)
        : ["RECEIVED", "ACCEPTED", "PREPARING"].includes(o.status)
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const nextAction = (status: Order["status"]) => {
    switch (status) {
      case "RECEIVED":
        return { label: "Accept Ticket", next: "ACCEPTED", cls: "bg-sky-600 hover:bg-sky-500" };
      case "ACCEPTED":
        return { label: "Start Cooking", next: "PREPARING", cls: "bg-amber-600 hover:bg-amber-500" };
      case "PREPARING":
        return { label: "Mark Ready", next: "READY", cls: "bg-emerald-600 hover:bg-emerald-500" };
      case "READY":
        return { label: "Mark Served", next: "SERVED", cls: "bg-slate-600 hover:bg-slate-500" };
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* KDS Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white">
            <ChefHat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">
              {restaurant?.name || "Kitchen Display System"} — KDS
            </h1>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>Active Tickets: {activeTickets.length}</span>
              <span className={connected ? "text-emerald-400" : "text-red-400"}>
                {connected ? "● Live Connected" : "● Offline (Polling)"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowReady((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {showReady ? "Hide Ready Tickets" : "Show Ready Tickets"}
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold ${
              soundEnabled
                ? "bg-emerald-900/60 text-emerald-300 border border-emerald-700"
                : "bg-slate-800 text-slate-400 border border-slate-700"
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span>{soundEnabled ? "Sound On" : "Muted"}</span>
          </button>

          <button
            type="button"
            onClick={() => token && loadOrders(token)}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
            title="Refresh Queue"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          <Link
            href="/manager"
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-500"
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Manager Portal</span>
          </Link>
        </div>
      </header>

      {!connected && (
        <div className="bg-red-900/80 border-b border-red-700 px-5 py-2 text-xs font-semibold text-red-100 flex items-center gap-2">
          <WifiOff className="h-4 w-4" />
          <span>Connection interrupted — auto-reconnecting and polling every 10s.</span>
        </div>
      )}

      {/* Ticket Grid */}
      <main className="flex-1 p-5">
        {activeTickets.length === 0 ? (
          <div className="flex h-[65vh] flex-col items-center justify-center text-center space-y-3">
            <CheckCircle2 className="h-14 w-14 text-emerald-500/60" />
            <h2 className="text-xl font-bold text-slate-300">All Kitchen Tickets Cleared</h2>
            <p className="text-sm text-slate-500">
              New orders placed from table QR codes will appear here instantly with an audio chime.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {activeTickets.map((order) => {
              const mins = getElapsedMinutes(order.createdAt, nowMs);
              // Colour-coded timers: green (<10m), amber (10-20m), red (>20m)
              const timerTone =
                mins >= 20
                  ? "bg-red-600 text-white"
                  : mins >= 10
                  ? "bg-amber-500 text-slate-950"
                  : "bg-emerald-600 text-white";

              const action = nextAction(order.status);

              return (
                <div
                  key={order.id}
                  className={`flex flex-col rounded-2xl border-2 bg-slate-900 overflow-hidden shadow-lg ${
                    order.status === "RECEIVED"
                      ? "border-orange-500"
                      : order.status === "READY"
                      ? "border-emerald-500"
                      : "border-slate-700"
                  }`}
                >
                  {/* Ticket Header */}
                  <div className="flex items-center justify-between bg-slate-800/90 px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xl font-black text-white">
                          Table {order.table?.number || "?"}
                        </span>
                        <span className="rounded bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                          R#{order.roundNumber}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatTime(order.createdAt)} • {order.table?.area}
                      </div>
                    </div>

                    <div className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-extrabold ${timerTone}`}>
                      <Clock className="h-3.5 w-3.5" />
                      <span>{formatElapsed(order.createdAt, nowMs)}</span>
                    </div>
                  </div>

                  {/* Status Pill & ETA */}
                  <div className="px-4 pt-3 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
                        order.status === "RECEIVED"
                          ? "bg-orange-500/20 text-orange-300"
                          : order.status === "PREPARING"
                          ? "bg-amber-500/20 text-amber-300"
                          : order.status === "READY"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-sky-500/20 text-sky-300"
                      }`}
                    >
                      <Flame className="h-3 w-3" />
                      {order.status}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                        ETA ~{order.estimatedPrepMinutes || 15}m
                      </span>
                      {order.status !== "READY" && (
                        <button
                          type="button"
                          onClick={() =>
                            updateStatus(
                              order.id,
                              order.status,
                              Math.min(120, (order.estimatedPrepMinutes || 15) + 5)
                            )
                          }
                          className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-slate-700"
                          title="Add 5 minutes to guest ETA countdown"
                        >
                          +5m
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Items */}
                  <div className="flex-1 p-4 space-y-2.5">
                    {order.items.map((item) => {
                      const addOns = JSON.parse(item.addOnsJsonSnapshot || "[]") as Array<{
                        name: string;
                      }>;
                      return (
                        <div key={item.id} className="border-b border-slate-800 pb-2 last:border-0">
                          <div className="flex items-start gap-2">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sm font-black text-amber-400">
                              {item.quantity}
                            </span>
                            <div className="flex-1">
                              <div className="flex items-center gap-1.5">
                                <VegMarker isVeg={item.isVegSnapshot} />
                                <span className="font-bold text-sm text-white">
                                  {item.itemNameSnapshot}
                                </span>
                              </div>
                              {item.variantNameSnapshot && (
                                <div className="text-xs text-sky-300 mt-0.5">
                                  • {item.variantNameSnapshot}
                                </div>
                              )}
                              {addOns.length > 0 && (
                                <div className="text-xs text-amber-300 mt-0.5">
                                  + {addOns.map((a) => a.name).join(", ")}
                                </div>
                              )}
                              {item.note && (
                                <div className="mt-1 rounded bg-red-950/60 border border-red-800/60 px-2 py-1 text-xs font-medium text-red-200">
                                  Note: {item.note}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {order.notes && (
                      <div className="rounded-xl bg-amber-950/50 border border-amber-700/60 p-2.5 text-xs font-semibold text-amber-200">
                        Order Note: {order.notes}
                      </div>
                    )}
                  </div>

                  {/* One-tap Action */}
                  {action && (
                    <div className="p-3 bg-slate-800/50 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => updateStatus(order.id, action.next)}
                        className={`w-full rounded-xl py-3 text-sm font-extrabold text-white shadow transition ${action.cls}`}
                      >
                        {action.label}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
