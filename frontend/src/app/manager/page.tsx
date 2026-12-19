"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import { createAuthClient } from "@neon/auth";
import {
  ArrowUpRight,
  Banknote,
  BarChart3,
  BellRing,
  Check,
  ChefHat,
  ClipboardList,
  Clock,
  Crown,
  ExternalLink,
  Grid2X2,
  LogOut,
  MapPin,
  Plus,
  QrCode,
  Receipt,
  RotateCcw,
  Sparkles,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  XCircle,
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
import { GpsGuardTab } from "@/components/manager/GpsGuardTab";
import { StaffOrderModal } from "@/components/manager/StaffOrderModal";

type PortalTab = "orders" | "floor" | "alerts" | "billing" | "menu" | "tables" | "gps" | "reports";

interface BootstrapData {
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  orders: Order[];
  alerts: ServiceRequest[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeSessions: TableSession[];
}

const GLASS_CARD =
  "rounded-3xl border border-white/10 bg-white/[0.045] backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]";

export default function ManagerPortalPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<PortalTab>("orders");
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [areaFilter, setAreaFilter] = useState("ALL");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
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
    setLoadError("");
  }, []);

  useEffect(() => {
    const t = localStorage.getItem("naveen_staff_token");
    const u = localStorage.getItem("naveen_staff_user");
    if (!t || !u) {
      router.push("/manager/login");
      return;
    }

    let parsed: StaffUser;
    try {
      parsed = JSON.parse(u) as StaffUser;
    } catch {
      localStorage.removeItem("naveen_staff_token");
      localStorage.removeItem("naveen_staff_user");
      router.push("/manager/login");
      return;
    }

    setToken(t);
    setUser(parsed);
    loadBootstrap(t).catch((err: unknown) => {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem("naveen_staff_token");
        localStorage.removeItem("naveen_staff_user");
        router.push("/manager/login");
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the backend API. Please retry."
        );
      }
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

  const handleLogout = async () => {
    localStorage.removeItem("naveen_staff_token");
    localStorage.removeItem("naveen_staff_user");
    try {
      const st = await apiFetch<{ neonAuthBaseUrl?: string | null }>("/api/auth/setup-status");
      const authUrl = st.neonAuthBaseUrl || process.env.NEXT_PUBLIC_NEON_AUTH_URL;
      if (authUrl) {
        await createAuthClient(authUrl).signOut();
      }
    } catch {
      // Ignore if Neon Auth not active
    }
    router.push("/manager/login");
  };

  const updateOrderStatus = async (orderId: string, status: string, reason = "") => {
    await apiFetch(`/api/manager/orders/${orderId}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status, cancelReason: reason }),
    });
    await loadBootstrap(token);
    showToast(`Order marked ${status}`);
  };

  const handleAlertAction = async (alertId: string, status: "ACKNOWLEDGED" | "RESOLVED") => {
    await apiFetch(`/api/manager/alerts/${alertId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
    await loadBootstrap(token);
    showToast(`Alert ${status.toLowerCase()}`);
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
    showToast("Discount applied");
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
      <div className="min-h-screen bg-[#070606] flex flex-col items-center justify-center p-6 text-stone-300">
        {loadError ? (
          <div className={`${GLASS_CARD} max-w-md w-full p-7 text-center space-y-4`}>
            <WifiOff className="h-8 w-8 text-amber-400 mx-auto" />
            <h2 className="text-base font-bold text-white">Connection Interrupted</h2>
            <p className="text-xs text-stone-300 leading-relaxed">{loadError}</p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  if (token) loadBootstrap(token).catch((e) => setLoadError(String(e)));
                }}
                className="rounded-xl bg-amber-200 px-4 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-100"
              >
                Retry Connection
              </button>
              <Link
                href="/manager/login"
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.1]"
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Sparkles className="h-6 w-6 animate-pulse text-amber-400" />
            <p className="text-xs font-semibold tracking-widest uppercase text-stone-400">
              Loading Floor Operations Suite…
            </p>
          </div>
        )}
      </div>
    );
  }

  const pendingAlerts = data.alerts.filter((a) => a.status !== "RESOLVED");
  const activeOrders = data.orders.filter((o) =>
    ["RECEIVED", "ACCEPTED", "PREPARING", "READY"].includes(o.status)
  );
  const filteredActiveOrders = activeOrders.filter(
    (o) => orderStatusFilter === "ALL" || o.status === orderStatusFilter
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
    { id: "gps", label: "GPS Guard", icon: MapPin, visible: isOwnerOrManager },
    { id: "reports", label: "Reports", icon: BarChart3, visible: isOwnerOrManager || user.role === "CASHIER" },
  ];

  const areas = ["ALL", ...new Set(data.tables.map((t) => t.area))];
  const visibleTables = data.tables.filter(
    (t) => areaFilter === "ALL" || t.area === areaFilter
  );
  const selectedTable =
    data.tables.find((t) => t.id === selectedTableId) || visibleTables[0] || null;
  const occupiedTablesCount = data.tables.filter((t) => t.status !== "FREE").length;

  const tableGlassStyle = (status: TableInfo["status"]) => {
    switch (status) {
      case "FREE":
        return "border-emerald-400/25 bg-emerald-500/10 text-emerald-200";
      case "OCCUPIED":
        return "border-sky-400/30 bg-sky-500/15 text-sky-200";
      case "ORDER_PLACED":
        return "border-orange-400/40 bg-orange-500/15 text-orange-200";
      case "WAITING_FOR_BILL":
        return "border-amber-400/50 bg-amber-500/20 text-amber-100";
      case "PAID":
        return "border-purple-400/35 bg-purple-500/15 text-purple-200";
    }
  };

  const orderStatusPill = (status: Order["status"]) => {
    switch (status) {
      case "RECEIVED":
        return "bg-sky-500/15 text-sky-200 border-sky-400/30";
      case "ACCEPTED":
        return "bg-indigo-500/15 text-indigo-200 border-indigo-400/30";
      case "PREPARING":
        return "bg-amber-500/15 text-amber-200 border-amber-400/35";
      case "READY":
        return "bg-emerald-500/20 text-emerald-200 border-emerald-400/40";
      default:
        return "bg-white/10 text-stone-300 border-white/15";
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#070606] text-stone-100 flex">
      {/* Ambient Obsidian Glass Aurora Background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/3 h-[500px] w-[500px] rounded-full bg-orange-500/12 blur-[150px]" />
        <div className="absolute top-1/2 -right-32 h-[440px] w-[440px] rounded-full bg-amber-500/10 blur-[140px]" />
        <div className="absolute -bottom-32 left-10 h-[420px] w-[420px] rounded-full bg-emerald-500/10 blur-[140px]" />
      </div>

      {/* Desktop Frosted Left Navigation Sidebar */}
      <aside className="relative z-20 hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-white/[0.025] backdrop-blur-2xl p-5">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-400 text-stone-950 font-black shadow-lg">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-white">
                {data.restaurant.name}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-orange-300">
                <span>{user.role} Console</span>
              </div>
            </div>
          </div>

          <nav className="space-y-1.5">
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
                    className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-orange-500/20 to-amber-400/15 text-amber-100 border border-amber-300/30 shadow-sm"
                        : "text-stone-400 hover:bg-white/[0.05] hover:text-stone-100 border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? "text-amber-300" : "text-stone-400"}`} />
                      <span>{n.label}</span>
                    </span>
                    {typeof n.badge === "number" && n.badge > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          n.id === "alerts"
                            ? "bg-red-500 text-white animate-pulse"
                            : "bg-amber-300/20 text-amber-200"
                        }`}
                      >
                        {n.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-4">
          {user.role === "OWNER" && (
            <Link
              href="/owner"
              className="flex items-center justify-between rounded-2xl border border-amber-300/25 bg-amber-400/10 px-3.5 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 transition"
            >
              <span className="flex items-center gap-2">
                <Crown className="h-3.5 w-3.5" />
                <span>Owner Suite</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}

          <Link
            href="/kds"
            className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.08] transition"
          >
            <span className="flex items-center gap-2">
              <ChefHat className="h-3.5 w-3.5 text-amber-400" />
              <span>Kitchen Display</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-stone-400" />
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-stone-400 hover:bg-red-500/10 hover:text-red-300 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out ({user.name})</span>
          </button>
        </div>
      </aside>

      {/* Main Operations Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Sticky Frosted Top Bar */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070606]/75 backdrop-blur-xl px-4 sm:px-7 py-3.5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex lg:hidden h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-400 text-stone-950 font-black">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                    {navItems.find((n) => n.id === tab)?.label}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                      connected
                        ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                        : "border-red-400/30 bg-red-500/10 text-red-300"
                    }`}
                  >
                    {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                    <span>{connected ? "Live Sync" : "10s Poll"}</span>
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-stone-400">
                  Signed in as {user.name} ({user.role}) • Floor &amp; Kitchen Suite
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStaffOrderOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-white px-3.5 py-2 text-xs font-bold text-stone-950 shadow-md hover:brightness-105 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Order for Table</span>
              </button>

              {user.role === "OWNER" && (
                <Link
                  href="/owner"
                  className="inline-flex lg:hidden items-center gap-1 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200"
                >
                  <Crown className="h-3.5 w-3.5" />
                </Link>
              )}

              <Link
                href="/kds"
                className="inline-flex lg:hidden items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-bold text-stone-200"
              >
                <ChefHat className="h-3.5 w-3.5 text-amber-400" />
              </Link>

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className="rounded-2xl border border-white/10 bg-white/[0.05] p-2 text-stone-300 hover:bg-white/[0.1] transition"
                title={soundEnabled ? "Mute alerts" : "Unmute alerts"}
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-emerald-300" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => loadBootstrap(token)}
                className="rounded-2xl border border-white/10 bg-white/[0.05] p-2 text-stone-300 hover:bg-white/[0.1] transition"
                title="Refresh state"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="rounded-2xl border border-white/10 bg-white/[0.05] p-2 text-stone-300 hover:bg-red-500/20 hover:text-red-200 transition lg:hidden"
                title="Sign Out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Tab Strip */}
          <div className="mt-3 flex lg:hidden gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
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
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-amber-200 text-stone-950"
                        : "border border-white/10 bg-white/[0.04] text-stone-300"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{n.label}</span>
                    {typeof n.badge === "number" && n.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-black ${
                          n.id === "alerts"
                            ? "bg-red-600 text-white"
                            : "bg-orange-600 text-white"
                        }`}
                      >
                        {n.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </header>

        {/* Disconnected Alert Bar */}
        {!connected && (
          <div className="border-b border-red-400/30 bg-red-600/20 px-4 py-2 text-xs font-bold text-red-200 flex items-center justify-center gap-2 backdrop-blur-md">
            <WifiOff className="h-4 w-4" />
            <span>Real-time socket disconnected — auto-reconnecting with 10s polling fallback</span>
          </div>
        )}

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-amber-300/35 bg-stone-950/90 backdrop-blur-xl px-4 py-3 text-xs font-bold text-amber-100 shadow-2xl">
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-7 space-y-6">
          {/* Quick Live Operations Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`${GLASS_CARD} p-4 text-left hover:border-white/20 transition`}
            >
              <div className="text-[11px] font-semibold text-stone-400">Active Rounds</div>
              <div className="mt-1 text-2xl font-black text-white">{activeOrders.length}</div>
            </button>
            <button
              type="button"
              onClick={() => setTab("floor")}
              className={`${GLASS_CARD} p-4 text-left hover:border-white/20 transition`}
            >
              <div className="text-[11px] font-semibold text-stone-400">Busy Tables</div>
              <div className="mt-1 text-2xl font-black text-amber-200">
                {occupiedTablesCount}/{data.tables.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setTab("alerts")}
              className={`${GLASS_CARD} p-4 text-left hover:border-white/20 transition`}
            >
              <div className="text-[11px] font-semibold text-stone-400">Pending Alerts</div>
              <div
                className={`mt-1 text-2xl font-black ${
                  pendingAlerts.length > 0 ? "text-red-300" : "text-emerald-300"
                }`}
              >
                {pendingAlerts.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => canBill && setTab("billing")}
              className={`${GLASS_CARD} p-4 text-left hover:border-white/20 transition`}
            >
              <div className="text-[11px] font-semibold text-stone-400">Open Bills</div>
              <div className="mt-1 text-2xl font-black text-white">
                {
                  data.activeSessions.filter(
                    (s) =>
                      s.status !== "PAID" &&
                      (s.orders.some((o) => o.status !== "CANCELLED") || s.total > 0)
                  ).length
                }
              </div>
            </button>
          </div>

          {/* ================= TAB: LIVE ORDERS ================= */}
          {tab === "orders" && (
            <div className="space-y-6">
              {pendingAlerts.length > 0 && (
                <div className="rounded-3xl border border-amber-400/35 bg-amber-500/15 backdrop-blur-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs font-bold text-amber-100">
                    <BellRing className="h-4 w-4 text-amber-300 animate-bounce" />
                    <span>
                      {pendingAlerts.length} pending table alert(s) — Table{" "}
                      {pendingAlerts.map((a) => a.table?.number).join(", ")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("alerts")}
                    className="rounded-xl bg-amber-200 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-100"
                  >
                    View Alerts
                  </button>
                </div>
              )}

              <div className={`${GLASS_CARD} p-6 space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Active Kitchen &amp; Service Orders ({filteredActiveOrders.length})
                    </h2>
                    <p className="text-xs text-stone-400">
                      Orders arrive within 2 seconds via real-time WebSocket sync
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {["ALL", "RECEIVED", "ACCEPTED", "PREPARING", "READY"].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setOrderStatusFilter(st)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          orderStatusFilter === st
                            ? "bg-amber-200 text-stone-950"
                            : "border border-white/10 bg-white/[0.04] text-stone-300 hover:text-white"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredActiveOrders.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-stone-400">
                    No active orders match this filter right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredActiveOrders.map((order) => (
                      <div
                        key={order.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 flex flex-col justify-between space-y-3"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="rounded-xl bg-amber-200 px-2.5 py-1 text-xs font-black text-stone-950">
                                  Table {order.table?.number || "?"}
                                </span>
                                <span className="text-xs font-bold text-orange-300">
                                  Round #{order.roundNumber}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-stone-400">
                                <span>{formatTime(order.createdAt)}</span>
                                <span className="inline-flex items-center gap-1 font-bold text-amber-200">
                                  <Clock className="h-3 w-3" />
                                  {formatElapsed(order.createdAt, nowMs)}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`rounded-full border px-2.5 py-1 text-[10px] font-extrabold ${orderStatusPill(
                                order.status
                              )}`}
                            >
                              {order.status}
                            </span>
                          </div>

                          <div className="space-y-1.5 border-t border-white/10 pt-2.5 text-sm">
                            {order.items.map((it) => {
                              const addOns = JSON.parse(it.addOnsJsonSnapshot || "[]") as Array<{
                                name: string;
                              }>;
                              return (
                                <div key={it.id} className="flex justify-between gap-2">
                                  <div>
                                    <div className="font-semibold text-stone-100 text-xs sm:text-sm">
                                      {it.quantity}× {it.itemNameSnapshot}
                                    </div>
                                    {(it.variantNameSnapshot || addOns.length > 0) && (
                                      <div className="text-[11px] text-stone-400">
                                        {[it.variantNameSnapshot, ...addOns.map((a) => `+ ${a.name}`)]
                                          .filter(Boolean)
                                          .join(" • ")}
                                      </div>
                                    )}
                                    {it.note && (
                                      <div className="text-[11px] italic text-red-300">
                                        Note: {it.note}
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-xs font-semibold text-stone-300 shrink-0">
                                    {formatINR(it.lineTotal)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {order.notes && (
                            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                              Order Note: {order.notes}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
                          {order.status === "RECEIVED" && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(order.id, "ACCEPTED")}
                              className="flex-1 rounded-xl bg-sky-400 py-2 text-xs font-bold text-stone-950 hover:bg-sky-300"
                            >
                              Accept
                            </button>
                          )}
                          {["RECEIVED", "ACCEPTED"].includes(order.status) && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(order.id, "PREPARING")}
                              className="flex-1 rounded-xl bg-amber-400 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300"
                            >
                              Preparing
                            </button>
                          )}
                          {["ACCEPTED", "PREPARING"].includes(order.status) && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(order.id, "READY")}
                              className="flex-1 rounded-xl bg-emerald-400 py-2 text-xs font-bold text-stone-950 hover:bg-emerald-300"
                            >
                              Ready
                            </button>
                          )}
                          {order.status === "READY" && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(order.id, "SERVED")}
                              className="flex-1 rounded-xl bg-white py-2 text-xs font-bold text-stone-950 hover:bg-stone-100"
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
                            className="rounded-xl border border-red-400/30 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-500/15"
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
                <div className={`${GLASS_CARD} p-6 space-y-3`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                    Recent Served / Cancelled ({completedOrders.slice(0, 8).length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {completedOrders.slice(0, 8).map((o) => (
                      <div
                        key={o.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs space-y-1"
                      >
                        <div className="flex justify-between font-bold">
                          <span className="text-stone-100">
                            Table {o.table?.number} (R#{o.roundNumber})
                          </span>
                          <span
                            className={
                              o.status === "CANCELLED" ? "text-red-300" : "text-emerald-300"
                            }
                          >
                            {o.status}
                          </span>
                        </div>
                        <div className="text-stone-400">
                          {o.items.length} items • {formatINR(o.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB: TABLE FLOOR ================= */}
          {tab === "floor" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className={`${GLASS_CARD} lg:col-span-8 p-6 space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">Dining Floor Map</h2>
                    <p className="text-xs text-stone-400">
                      Click any table to inspect running session, settle cash, or clear table
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {areas.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setAreaFilter(a)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          areaFilter === a
                            ? "bg-amber-200 text-stone-950"
                            : "border border-white/10 bg-white/[0.04] text-stone-300 hover:text-white"
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>

                {visibleTables.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-xs text-stone-400">
                    No tables found. Create tables in the Tables &amp; QR tab.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {visibleTables.map((t) => {
                      const isSelected = selectedTable?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTableId(t.id)}
                          className={`rounded-2xl border p-4 text-left transition ${tableGlassStyle(
                            t.status
                          )} ${
                            isSelected ? "ring-2 ring-amber-300 scale-[1.01]" : "hover:brightness-110"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-lg font-black">T{t.number}</span>
                            <span className="rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-bold">
                              {t.area}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] font-semibold opacity-85 truncate">
                            {t.status.replace(/_/g, " ")}
                          </div>
                          {t.activeSession ? (
                            <div className="mt-2 border-t border-white/15 pt-2 text-xs font-black">
                              {formatINR(t.activeSession.total)}
                            </div>
                          ) : (
                            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] opacity-65">
                              {t.capacity} seats
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Selected Table Inspector */}
              <div className={`${GLASS_CARD} lg:col-span-4 p-6 flex flex-col justify-between space-y-5`}>
                {selectedTable ? (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-extrabold text-white">
                            {selectedTable.name}
                          </h3>
                          <p className="text-xs text-stone-400">
                            Table #{selectedTable.number} • {selectedTable.area} •{" "}
                            {selectedTable.capacity} seats
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${tableGlassStyle(
                            selectedTable.status
                          )}`}
                        >
                          {selectedTable.status.replace(/_/g, " ")}
                        </span>
                      </div>

                      {selectedTable.activeSession ? (
                        <div className="space-y-3 border-t border-white/10 pt-3">
                          <div className="flex items-baseline justify-between">
                            <span className="text-xs text-stone-400">
                              Running Bill ({selectedTable.activeSession.orders.length} rounds)
                            </span>
                            <span className="text-2xl font-black text-amber-200">
                              {formatINR(selectedTable.activeSession.total)}
                            </span>
                          </div>

                          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {selectedTable.activeSession.orders.flatMap((o) =>
                              o.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="flex justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-xs"
                                >
                                  <span className="text-stone-200">
                                    {it.quantity}× {it.itemNameSnapshot}
                                  </span>
                                  <span className="font-semibold text-stone-300">
                                    {formatINR(it.lineTotal)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-stone-400">
                          Table is currently free and ready for incoming diners.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 border-t border-white/10 pt-4">
                      {selectedTable.activeSession &&
                        selectedTable.activeSession.status !== "PAID" &&
                        selectedTable.activeSession.total > 0 &&
                        canBill && (
                          <button
                            type="button"
                            onClick={() => handleMarkCashPaid(selectedTable.activeSession!.id)}
                            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                          >
                            Mark Cash Paid
                          </button>
                        )}
                      <div className="grid grid-cols-2 gap-2">
                        {selectedTable.status !== "FREE" && (
                          <button
                            type="button"
                            onClick={() => handleResetTable(selectedTable.id)}
                            className="rounded-xl border border-amber-300/30 bg-amber-400/15 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/25"
                          >
                            Free Table
                          </button>
                        )}
                        <a
                          href={`/t/${data.restaurant.slug}/${selectedTable.qrToken}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] py-2 text-xs font-bold text-stone-100 hover:bg-white/[0.1] ${
                            selectedTable.status === "FREE" ? "col-span-2" : ""
                          }`}
                        >
                          <span>QR Menu</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-stone-400">Select a table to view details.</div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB: ALERTS ================= */}
          {tab === "alerts" && (
            <div className={`${GLASS_CARD} p-6 space-y-4`}>
              <div>
                <h2 className="text-base font-bold text-white">
                  Waiter Calls, Bill Requests &amp; Cash Alerts
                </h2>
                <p className="text-xs text-stone-400">
                  Acknowledge and resolve live requests from dining tables
                </p>
              </div>
              {data.alerts.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-stone-400">
                  No alerts yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.alerts.map((al) => (
                    <div
                      key={al.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                        al.status === "PENDING"
                          ? "border-red-400/40 bg-red-500/15"
                          : al.status === "ACKNOWLEDGED"
                          ? "border-amber-400/35 bg-amber-500/15"
                          : "border-white/10 bg-white/[0.03] opacity-65"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-xl bg-amber-200 px-2.5 py-0.5 text-xs font-black text-stone-950">
                            Table {al.table?.number || "?"}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {al.type.replace(/_/g, " ")}
                          </span>
                          <span className="text-xs text-stone-400">{formatTime(al.createdAt)}</span>
                        </div>
                        {al.reason && <div className="mt-1 text-xs text-stone-200">{al.reason}</div>}
                      </div>

                      <div className="flex items-center gap-2">
                        {al.status === "PENDING" && (
                          <button
                            type="button"
                            onClick={() => handleAlertAction(al.id, "ACKNOWLEDGED")}
                            className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300"
                          >
                            Acknowledge
                          </button>
                        )}
                        {al.status !== "RESOLVED" ? (
                          <button
                            type="button"
                            onClick={() => handleAlertAction(al.id, "RESOLVED")}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Resolve</span>
                          </button>
                        ) : (
                          <span className="text-xs font-bold text-emerald-300">Resolved ✓</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB: BILLING & CASH ================= */}
          {tab === "billing" && (
            <div className={`${GLASS_CARD} p-6 space-y-4`}>
              <div>
                <h2 className="text-base font-bold text-white">
                  Active Table Bills &amp; Payment Settlements
                </h2>
                <p className="text-xs text-stone-400">
                  Process cash handovers, apply courtesy discounts, or issue refunds
                </p>
              </div>
              {data.activeSessions.filter(
                (s) => s.orders.some((o) => o.status !== "CANCELLED") || s.total > 0
              ).length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-stone-400">
                  No open or recently paid table sessions.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {data.activeSessions
                    .filter(
                      (s) => s.orders.some((o) => o.status !== "CANCELLED") || s.total > 0
                    )
                    .map((sess) => {
                    const paidPayment = sess.payments.find((p) => p.status === "PAID");
                    return (
                      <div
                        key={sess.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-base font-extrabold text-white">
                              Table {sess.table?.number} ({sess.table?.area})
                            </div>
                            <div className="text-xs text-stone-400">
                              Started {formatTime(sess.startedAt)} • Status: {sess.status}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xl font-black text-amber-200">
                              {formatINR(sess.total)}
                            </div>
                            <div className="text-[11px] text-stone-400">
                              Subtotal {formatINR(sess.subtotal)} + GST {formatINR(sess.taxAmount)}
                            </div>
                          </div>
                        </div>

                        {sess.discountAmount > 0 && (
                          <div className="text-xs font-semibold text-emerald-300">
                            Discount: −{formatINR(sess.discountAmount)} ({sess.discountReason})
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                          {sess.status !== "PAID" && sess.total > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMarkCashPaid(sess.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                              >
                                <Banknote className="h-4 w-4" />
                                <span>Mark Paid (Cash)</span>
                              </button>
                              {isOwnerOrManager && (
                                <button
                                  type="button"
                                  onClick={() => setDiscountTarget(sess)}
                                  className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-white hover:bg-white/[0.1]"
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
                              className="inline-flex items-center gap-1 rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-200 hover:bg-red-500/20"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Mark Refunded</span>
                            </button>
                          )}

                          {sess.table && (
                            <button
                              type="button"
                              onClick={() => handleResetTable(sess.table!.id)}
                              className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-stone-200 hover:bg-white/[0.1]"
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

          {/* ================= STUDIO WRAPPERS (CRISP CONTRAST) ================= */}
          {tab === "menu" && (
            <div className="rounded-3xl border border-white/15 bg-white/95 p-5 sm:p-6 text-stone-900 shadow-2xl">
              <MenuManagerTab
                token={token}
                categories={data.categories}
                menuItems={data.menuItems}
                onReload={() => loadBootstrap(token)}
              />
            </div>
          )}

          {tab === "tables" && (
            <div className="rounded-3xl border border-white/15 bg-white/95 p-5 sm:p-6 text-stone-900 shadow-2xl">
              <TablesQrTab
                token={token}
                restaurant={data.restaurant}
                tables={data.tables}
                onReload={() => loadBootstrap(token)}
              />
            </div>
          )}

          {tab === "gps" && (
            <div className="rounded-3xl border border-white/15 bg-white/95 p-5 sm:p-6 text-stone-900 shadow-2xl">
              <GpsGuardTab
                token={token}
                restaurant={data.restaurant}
                onReload={() => loadBootstrap(token)}
              />
            </div>
          )}

          {tab === "reports" && (
            <div className="rounded-3xl border border-white/15 bg-white/95 p-5 sm:p-6 text-stone-900 shadow-2xl">
              <ReportsTab token={token} />
            </div>
          )}
        </main>
      </div>

      {/* Cancel Order Reason Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-stone-950 p-6 shadow-2xl space-y-4 text-white">
            <div className="flex items-center gap-2 text-red-400 font-extrabold text-sm">
              <XCircle className="h-5 w-5" />
              <span>Cancel Table {cancelTarget.table?.number} Order?</span>
            </div>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason (e.g., Guest changed mind, item unavailable)"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-white outline-none focus:border-amber-300"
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
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-stone-300"
              >
                Keep Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {discountTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleApplyDiscount}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-stone-950 p-6 shadow-2xl space-y-4 text-white"
          >
            <h3 className="font-extrabold text-base">
              Apply Discount — Table {discountTarget.table?.number}
            </h3>
            <input
              type="number"
              min={0}
              required
              value={discountAmt}
              onChange={(e) => setDiscountAmt(e.target.value)}
              placeholder="Discount amount (₹)"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-white outline-none"
            />
            <input
              type="text"
              required
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              placeholder="Reason"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-white outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-amber-200 py-2.5 text-xs font-bold text-stone-950"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-stone-300"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Place Order Modal */}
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
