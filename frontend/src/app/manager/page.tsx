"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import { createAuthClient } from "@neon/auth";
import {
  BellRing,
  ChefHat,
  ClipboardList,
  Grid2X2,
  Receipt,
  UtensilsCrossed,
  QrCode,
  BarChart3,
  Settings,
  Volume2,
  VolumeX,
  WifiOff,
  LogOut,
  Plus,
  Check,
  XCircle,
  Clock,
  Banknote,
  RotateCcw,
} from "lucide-react";
import { apiFetch, SOCKET_URL } from "@/lib/api";
import { formatElapsed, formatINR, formatTime } from "@/lib/format";
import { playAlertChime } from "@/lib/sound";
import {
  MenuCategory,
  MenuItem,
  Order,
  RestaurantInfo,
  ServiceRequest,
  StaffUser,
  TableInfo,
  TableSession,
} from "@/lib/types";
import { MenuManagerTab } from "@/components/manager/MenuManagerTab";
import { TablesQrTab } from "@/components/manager/TablesQrTab";
import { ReportsTab } from "@/components/manager/ReportsTab";
import { StaffSettingsTab } from "@/components/manager/StaffSettingsTab";
import { StaffOrderModal } from "@/components/manager/StaffOrderModal";

type PortalTab = "orders" | "floor" | "alerts" | "billing" | "menu" | "tables" | "reports" | "settings";

interface BootstrapData {
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  orders: Order[];
  alerts: ServiceRequest[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeSessions: TableSession[];
}

export default function ManagerPortalPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [tab, setTab] = useState<PortalTab>("orders");
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [areaFilter, setAreaFilter] = useState("ALL");
  const [staffOrderOpen, setStaffOrderOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [discountTarget, setDiscountTarget] = useState<TableSession | null>(null);
  const [discountAmt, setDiscountAmt] = useState("50");
  const [discountReason, setDiscountReason] = useState("Manager courtesy discount");
  const [toast, setToast] = useState("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const loadBootstrap = useCallback(async (authToken: string) => {
    const res = await apiFetch<BootstrapData>("/api/manager/bootstrap", { token: authToken });
    setData(res);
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
    loadBootstrap(t).catch(() => {
      localStorage.removeItem("naveen_staff_token");
      router.push("/manager/login");
    });
  }, [router, loadBootstrap]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Real-time Socket.IO + auto-reconnect + fallback polling
  useEffect(() => {
    if (!token || !user) return;
    const socket: Socket = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
    });

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join:staff", { token, restaurantId: user.restaurantId });
    });
    socket.on("disconnect", () => setConnected(false));

    socket.on("order:created", (order: Order) => {
      if (soundEnabled) playAlertChime("order");
      showToast(`New Order: Table ${order.table?.number || "?"} (Round #${order.roundNumber})`);
      loadBootstrap(token).catch(() => {});
    });

    socket.on("order:updated", () => loadBootstrap(token).catch(() => {}));
    socket.on("table:updated", () => loadBootstrap(token).catch(() => {}));
    socket.on("session:updated", () => loadBootstrap(token).catch(() => {}));
    socket.on("menu:updated", () => loadBootstrap(token).catch(() => {}));

    socket.on("service:requested", (req: ServiceRequest) => {
      if (soundEnabled) playAlertChime("waiter");
      showToast(`Alert from Table ${req.table?.number || "?"}: ${req.reason || req.type}`);
      loadBootstrap(token).catch(() => {});
    });
    socket.on("service:updated", () => loadBootstrap(token).catch(() => {}));

    const poll = setInterval(() => {
      loadBootstrap(token).catch(() => {});
    }, 10000);

    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [token, user, soundEnabled, loadBootstrap, showToast]);

  const updateOrderStatus = async (orderId: string, status: string, reason = "") => {
    await apiFetch(`/api/manager/orders/${orderId}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status, cancelReason: reason }),
    });
    await loadBootstrap(token);
  };

  const handleAlertAction = async (alertId: string, status: "ACKNOWLEDGED" | "RESOLVED") => {
    await apiFetch(`/api/manager/alerts/${alertId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
    await loadBootstrap(token);
  };

  const handleMarkCashPaid = async (sessionId: string) => {
    await apiFetch(`/api/manager/sessions/${sessionId}/mark-cash-paid`, {
      method: "POST",
      token,
    });
    showToast("Cash payment marked received & session settled!");
    await loadBootstrap(token);
  };

  const handleResetTable = async (tableId: string) => {
    await apiFetch(`/api/manager/tables/${tableId}/reset`, {
      method: "POST",
      token,
    });
    showToast("Table marked Free for next guests");
    await loadBootstrap(token);
  };

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountTarget) return;
    await apiFetch(`/api/manager/sessions/${discountTarget.id}/discount`, {
      method: "POST",
      token,
      body: JSON.stringify({
        discountAmount: Number(discountAmt),
        discountReason,
      }),
    });
    setDiscountTarget(null);
    await loadBootstrap(token);
  };

  const handleRefund = async (paymentId: string) => {
    await apiFetch(`/api/manager/payments/${paymentId}/refund`, {
      method: "POST",
      token,
    });
    showToast("Payment marked refunded");
    await loadBootstrap(token);
  };

  if (!data || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-100">
        <div className="text-sm font-semibold text-stone-600">Loading Manager Portal...</div>
      </div>
    );
  }

  const pendingAlerts = data.alerts.filter((a) => a.status !== "RESOLVED");
  const activeOrders = data.orders.filter((o) =>
    ["RECEIVED", "ACCEPTED", "PREPARING", "READY"].includes(o.status)
  );
  const completedOrders = data.orders.filter((o) =>
    ["SERVED", "CANCELLED"].includes(o.status)
  );

  const isOwnerOrManager = user.role === "OWNER" || user.role === "MANAGER";
  const canBill = isOwnerOrManager || user.role === "CASHIER" || user.role === "WAITER";

  const navItems: Array<{
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    visible: boolean;
  }> = [
    { id: "orders", label: "Live Orders", icon: ClipboardList, badge: activeOrders.length, visible: true },
    { id: "floor", label: "Table Floor", icon: Grid2X2, visible: true },
    { id: "alerts", label: "Alerts", icon: BellRing, badge: pendingAlerts.length, visible: true },
    { id: "billing", label: "Billing & Cash", icon: Receipt, visible: canBill },
    { id: "menu", label: "Menu", icon: UtensilsCrossed, visible: isOwnerOrManager },
    { id: "tables", label: "Tables & QR", icon: QrCode, visible: isOwnerOrManager },
    { id: "reports", label: "Reports", icon: BarChart3, visible: isOwnerOrManager || user.role === "CASHIER" },
    { id: "settings", label: "Staff & Settings", icon: Settings, visible: isOwnerOrManager },
  ];

  const areas = ["ALL", ...new Set(data.tables.map((t) => t.area))];
  const visibleTables = data.tables.filter(
    (t) => areaFilter === "ALL" || t.area === areaFilter
  );

  const tableBadgeColor = (status: TableInfo["status"]) => {
    switch (status) {
      case "FREE":
        return "bg-emerald-50 border-emerald-200 text-emerald-900";
      case "OCCUPIED":
        return "bg-sky-50 border-sky-200 text-sky-900";
      case "ORDER_PLACED":
        return "bg-orange-50 border-orange-300 text-orange-950";
      case "WAITING_FOR_BILL":
        return "bg-amber-100 border-amber-400 text-amber-950";
      case "PAID":
        return "bg-purple-50 border-purple-200 text-purple-900";
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-stone-950 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 font-black">
            N
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-extrabold text-base">{data.restaurant.name}</h1>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                {user.role}
              </span>
            </div>
            <div className="text-[11px] text-stone-400">
              Signed in as {user.name} •{" "}
              <span className={connected ? "text-emerald-400" : "text-red-400"}>
                {connected ? "Real-time Connected" : "Reconnecting (Polling)"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStaffOrderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Order for Table</span>
          </button>

          <Link
            href="/kds"
            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-800 px-3 py-2 text-xs font-bold text-stone-100 hover:bg-stone-700"
          >
            <ChefHat className="h-4 w-4 text-amber-400" />
            <span>Kitchen Display</span>
          </Link>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="rounded-xl bg-stone-800 p-2 text-stone-200 hover:bg-stone-700"
            title={soundEnabled ? "Mute alerts" : "Unmute alerts"}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={async () => {
              localStorage.removeItem("naveen_staff_token");
              localStorage.removeItem("naveen_staff_user");
              try {
                const st = await apiFetch<{ neonAuthBaseUrl?: string | null }>(
                  "/api/auth/setup-status"
                );
                const authUrl = st.neonAuthBaseUrl || process.env.NEXT_PUBLIC_NEON_AUTH_URL;
                if (authUrl) {
                  await createAuthClient(authUrl).signOut();
                }
              } catch {
                // Ignore if Neon Auth not active
              }
              router.push("/manager/login");
            }}
            className="rounded-xl bg-stone-800 p-2 text-stone-300 hover:bg-red-900/60"
            title="Sign Out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Offline Banner (Edge Case PRD Section 5) */}
      {!connected && (
        <div className="bg-red-600 px-4 py-2 text-xs font-bold text-white flex items-center justify-center gap-2">
          <WifiOff className="h-4 w-4" />
          <span>Real-time socket disconnected — auto-reconnecting with 10s polling fallback</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="border-b border-stone-200 bg-white px-4 overflow-x-auto no-scrollbar">
        <div className="mx-auto flex max-w-7xl items-center gap-1">
          {navItems
            .filter((n) => n.visible)
            .map((n) => {
              const Icon = n.icon;
              const active = tab === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setTab(n.id)}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition ${
                    active
                      ? "border-orange-700 text-orange-800"
                      : "border-transparent text-stone-500 hover:text-stone-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{n.label}</span>
                  {typeof n.badge === "number" && n.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                        n.id === "alerts"
                          ? "bg-red-600 text-white animate-pulse"
                          : "bg-orange-100 text-orange-800"
                      }`}
                    >
                      {n.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      </nav>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-2xl bg-stone-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        {/* TAB: LIVE ORDERS */}
        {tab === "orders" && (
          <div className="space-y-6">
            {/* Active Alerts Strip */}
            {pendingAlerts.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <BellRing className="h-4 w-4 text-amber-700 animate-bounce" />
                  <span>
                    {pendingAlerts.length} pending table alert(s) — Table{" "}
                    {pendingAlerts.map((a) => a.table?.number).join(", ")}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("alerts")}
                  className="rounded-xl bg-amber-900 px-3 py-1.5 text-xs font-bold text-white"
                >
                  View Alerts
                </button>
              </div>
            )}

            <div>
              <h2 className="text-base font-extrabold text-stone-900 mb-3">
                Active Kitchen &amp; Service Orders ({activeOrders.length})
              </h2>
              {activeOrders.length === 0 ? (
                <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
                  No active orders right now. Orders placed by customers at tables will appear here in under 2 seconds.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {activeOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs flex flex-col justify-between space-y-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-lg bg-stone-900 px-2.5 py-1 text-sm font-black text-white">
                                Table {order.table?.number || "?"}
                              </span>
                              <span className="text-xs font-bold text-orange-700">
                                Round #{order.roundNumber}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-stone-500">
                              <span>Placed {formatTime(order.createdAt)}</span>
                              <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                                <Clock className="h-3 w-3" />
                                {formatElapsed(order.createdAt, nowMs)}
                              </span>
                            </div>
                          </div>
                          <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[11px] font-extrabold text-orange-800">
                            {order.status}
                          </span>
                        </div>

                        <div className="space-y-1.5 border-t border-stone-100 pt-2.5 text-sm">
                          {order.items.map((it) => {
                            const addOns = JSON.parse(it.addOnsJsonSnapshot || "[]") as Array<{
                              name: string;
                            }>;
                            return (
                              <div key={it.id} className="flex justify-between gap-2">
                                <div>
                                  <span className="font-bold text-stone-900">
                                    {it.quantity} × {it.itemNameSnapshot}
                                  </span>
                                  {(it.variantNameSnapshot || addOns.length > 0) && (
                                    <div className="text-[11px] text-stone-500">
                                      {[it.variantNameSnapshot, ...addOns.map((a) => `+ ${a.name}`)]
                                        .filter(Boolean)
                                        .join(" • ")}
                                    </div>
                                  )}
                                  {it.note && (
                                    <div className="text-[11px] italic text-red-700">
                                      Note: {it.note}
                                    </div>
                                  )}
                                </div>
                                <span className="text-xs font-semibold text-stone-600">
                                  {formatINR(it.lineTotal)}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {order.notes && (
                          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                            Order Note: {order.notes}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 border-t border-stone-100 pt-3">
                        {order.status === "RECEIVED" && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, "ACCEPTED")}
                            className="flex-1 rounded-xl bg-sky-600 py-2 text-xs font-bold text-white hover:bg-sky-700"
                          >
                            Accept
                          </button>
                        )}
                        {["RECEIVED", "ACCEPTED"].includes(order.status) && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, "PREPARING")}
                            className="flex-1 rounded-xl bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                          >
                            Preparing
                          </button>
                        )}
                        {["ACCEPTED", "PREPARING"].includes(order.status) && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, "READY")}
                            className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            Ready
                          </button>
                        )}
                        {order.status === "READY" && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, "SERVED")}
                            className="flex-1 rounded-xl bg-stone-900 py-2 text-xs font-bold text-white hover:bg-stone-800"
                          >
                            Mark Served
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(order);
                            setCancelReason("");
                          }}
                          className="rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {completedOrders.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-stone-500 mb-2">
                  Recent Served / Cancelled ({completedOrders.slice(0, 8).length})
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {completedOrders.slice(0, 8).map((o) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-stone-200 bg-white/80 p-3 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold">
                        <span>
                          Table {o.table?.number} (R#{o.roundNumber})
                        </span>
                        <span
                          className={
                            o.status === "CANCELLED" ? "text-red-600" : "text-emerald-700"
                          }
                        >
                          {o.status}
                        </span>
                      </div>
                      <div className="text-stone-500">
                        {o.items.length} items • {formatINR(o.subtotal)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: FLOOR VIEW */}
        {tab === "floor" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {areas.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAreaFilter(a)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-bold ${
                      areaFilter === a
                        ? "bg-stone-900 text-white"
                        : "border border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleTables.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-2xl border-2 p-4 space-y-3 transition ${tableBadgeColor(
                    t.status
                  )}`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-lg font-black">{t.name}</div>
                      <div className="text-xs opacity-75">
                        {t.area} • {t.capacity} Seats
                      </div>
                    </div>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-extrabold">
                      {t.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  {t.activeSession ? (
                    <div className="rounded-xl bg-white/80 p-3 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span>Running Bill</span>
                        <strong className="text-sm">{formatINR(t.activeSession.total)}</strong>
                      </div>
                      <div className="text-[11px] opacity-75">
                        Session: {t.activeSession.status} • {t.activeSession.orders.length} round(s)
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-white/50 p-3 text-xs opacity-70">
                      Available for guests
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {t.activeSession &&
                      t.activeSession.status !== "PAID" &&
                      t.activeSession.total > 0 &&
                      canBill && (
                        <button
                          type="button"
                          onClick={() => handleMarkCashPaid(t.activeSession!.id)}
                          className="flex-1 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          Mark Cash Paid
                        </button>
                      )}
                    {t.status !== "FREE" && (
                      <button
                        type="button"
                        onClick={() => handleResetTable(t.id)}
                        className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-stone-800 border border-stone-300 hover:bg-stone-50"
                      >
                        Free Table
                      </button>
                    )}
                    <a
                      href={`/t/${data.restaurant.slug}/${t.qrToken}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-white/90 px-3 py-2 text-xs font-bold text-stone-800 border border-stone-300"
                    >
                      QR Menu
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: ALERTS */}
        {tab === "alerts" && (
          <div className="space-y-4">
            <h2 className="text-base font-extrabold text-stone-900">
              Waiter Calls, Bill Requests &amp; Cash Alerts
            </h2>
            {data.alerts.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
                No alerts yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.alerts.map((al) => (
                  <div
                    key={al.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                      al.status === "PENDING"
                        ? "border-red-300 bg-red-50"
                        : al.status === "ACKNOWLEDGED"
                        ? "border-amber-300 bg-amber-50"
                        : "border-stone-200 bg-white opacity-70"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-stone-900 px-2.5 py-0.5 text-xs font-black text-white">
                          Table {al.table?.number || "?"}
                        </span>
                        <span className="text-sm font-extrabold text-stone-900">
                          {al.type.replace(/_/g, " ")}
                        </span>
                        <span className="text-xs text-stone-500">{formatTime(al.createdAt)}</span>
                      </div>
                      {al.reason && <div className="mt-1 text-xs text-stone-700">{al.reason}</div>}
                    </div>

                    <div className="flex items-center gap-2">
                      {al.status === "PENDING" && (
                        <button
                          type="button"
                          onClick={() => handleAlertAction(al.id, "ACKNOWLEDGED")}
                          className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white"
                        >
                          Acknowledge
                        </button>
                      )}
                      {al.status !== "RESOLVED" ? (
                        <button
                          type="button"
                          onClick={() => handleAlertAction(al.id, "RESOLVED")}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Resolve</span>
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700">Resolved ✓</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: BILLING & CASH */}
        {tab === "billing" && (
          <div className="space-y-4">
            <h2 className="text-base font-extrabold text-stone-900">
              Active Table Bills &amp; Payment Settlements
            </h2>
            {data.activeSessions.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
                No open or recently paid table sessions.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {data.activeSessions.map((sess) => {
                  const paidPayment = sess.payments.find((p) => p.status === "PAID");
                  return (
                    <div
                      key={sess.id}
                      className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-base font-extrabold text-stone-900">
                            Table {sess.table?.number} ({sess.table?.area})
                          </div>
                          <div className="text-xs text-stone-500">
                            Started {formatTime(sess.startedAt)} • Status: {sess.status}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-xl font-black text-stone-900">
                            {formatINR(sess.total)}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            Subtotal {formatINR(sess.subtotal)} + GST {formatINR(sess.taxAmount)}
                          </div>
                        </div>
                      </div>

                      {sess.discountAmount > 0 && (
                        <div className="text-xs font-semibold text-emerald-700">
                          Discount: −{formatINR(sess.discountAmount)} ({sess.discountReason})
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
                        {sess.status !== "PAID" && sess.total > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMarkCashPaid(sess.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                            >
                              <Banknote className="h-4 w-4" />
                              <span>Mark Paid (Cash)</span>
                            </button>
                            {isOwnerOrManager && (
                              <button
                                type="button"
                                onClick={() => setDiscountTarget(sess)}
                                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                              >
                                Apply Discount
                              </button>
                            )}
                          </>
                        )}

                        {paidPayment && isOwnerOrManager && (
                          <button
                            type="button"
                            onClick={() => handleRefund(paidPayment.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Mark Refunded</span>
                          </button>
                        )}

                        {sess.table && (
                          <button
                            type="button"
                            onClick={() => handleResetTable(sess.table!.id)}
                            className="rounded-xl bg-stone-100 px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-200"
                          >
                            Close &amp; Free Table
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: MENU */}
        {tab === "menu" && (
          <MenuManagerTab
            token={token}
            categories={data.categories}
            menuItems={data.menuItems}
            onReload={() => loadBootstrap(token)}
          />
        )}

        {/* TAB: TABLES & QR */}
        {tab === "tables" && (
          <TablesQrTab
            token={token}
            restaurant={data.restaurant}
            tables={data.tables}
            onReload={() => loadBootstrap(token)}
          />
        )}

        {/* TAB: REPORTS */}
        {tab === "reports" && <ReportsTab token={token} />}

        {/* TAB: STAFF & SETTINGS */}
        {tab === "settings" && (
          <StaffSettingsTab
            token={token}
            restaurant={data.restaurant}
            onReload={() => loadBootstrap(token)}
          />
        )}
      </main>

      {/* Cancel Order Reason Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-red-700 font-extrabold">
              <XCircle className="h-5 w-5" />
              <span>Cancel Table {cancelTarget.table?.number} Order?</span>
            </div>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason (e.g., Guest changed mind, item unavailable)"
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await updateOrderStatus(
                    cancelTarget.id,
                    "CANCELLED",
                    cancelReason || "Cancelled by staff"
                  );
                  setCancelTarget(null);
                }}
                className="flex-1 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white"
              >
                Confirm Cancel
              </button>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold text-stone-700"
              >
                Keep Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {discountTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleApplyDiscount}
            className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl space-y-4"
          >
            <h3 className="font-extrabold text-stone-900">
              Apply Discount — Table {discountTarget.table?.number}
            </h3>
            <input
              type="number"
              min={0}
              required
              value={discountAmt}
              onChange={(e) => setDiscountAmt(e.target.value)}
              placeholder="Discount amount (₹)"
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              placeholder="Reason"
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white"
              >
                Apply Discount
              </button>
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold text-stone-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Assisted Order Modal */}
      <StaffOrderModal
        open={staffOrderOpen}
        onClose={() => setStaffOrderOpen(false)}
        token={token}
        tables={data.tables}
        menuItems={data.menuItems}
        onCreated={() => loadBootstrap(token)}
      />
    </div>
  );
}
