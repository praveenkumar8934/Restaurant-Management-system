"use client";

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import { createAuthClient } from "@neon/auth";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Command,
  CreditCard,
  Crown,
  Flame,
  LayoutGrid,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  Palette,
  Percent,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Ticket,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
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
import { KdsSecurityTab } from "@/components/manager/KdsSecurityTab";
import { CustomersTab } from "@/components/manager/CustomersTab";
import { ScratchCardsTab } from "@/components/manager/ScratchCardsTab";
import { StaffOrderModal } from "@/components/manager/StaffOrderModal";
import {
  ColorMode,
  OWNER_THEMES,
  OwnerThemeId,
  getGlassTheme,
  getGlassSurfaces,
  AnimatedMetric,
  GlassSparkline,
  SplineAreaChart,
  DonutGauge,
} from "@/components/owner/GlassCharts";

if (typeof window !== "undefined") {
  gsap.registerPlugin(Flip);
}

type PortalTab =
  | "orders"
  | "floor"
  | "alerts"
  | "billing"
  | "menu"
  | "tables"
  | "gps"
  | "kds_lock"
  | "customers"
  | "scratch_cards"
  | "reports";

type OverviewTab = "orders" | "floor" | "alerts" | "billing";

interface BootstrapData {
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  orders: Order[];
  alerts: ServiceRequest[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeSessions: TableSession[];
}

const FLIP_TABS: OverviewTab[] = ["orders", "floor", "alerts", "billing"];

function isFlipTab(t: PortalTab): t is OverviewTab {
  return (FLIP_TABS as string[]).includes(t);
}

export default function ManagerPortalPage() {
  const router = useRouter();
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [tab, setTab] = useState<PortalTab>("orders");
  const [themeId, setThemeId] = useState<OwnerThemeId>("nebula");
  const [colorMode, setColorMode] = useState<ColorMode>("dark");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [loadError, setLoadError] = useState<string>("");

  // Filters & inspector state
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");
  const [areaFilter, setAreaFilter] = useState<string>("ALL");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [staffOrderOpen, setStaffOrderOpen] = useState(false);

  // Discount & Cancel modals
  const [discountTarget, setDiscountTarget] = useState<TableSession | null>(null);
  const [discountAmt, setDiscountAmt] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // GSAP Flip container + captured pre-switch snapshot
  const gridRef = useRef<HTMLDivElement | null>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);
  const bootstrapTimerRef = useRef<number | null>(null);

  const theme = getGlassTheme(themeId, colorMode);
  const s = getGlassSurfaces(colorMode);
  const isLight = colorMode === "light";

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Load persisted glass theme + light/dark mode
  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem("naveen_manager_theme") as OwnerThemeId | null) ||
        (localStorage.getItem("naveen_owner_theme") as OwnerThemeId | null);
      if (savedTheme && OWNER_THEMES[savedTheme]) setThemeId(savedTheme);

      const savedMode = localStorage.getItem("naveen_ui_mode") as ColorMode | null;
      if (savedMode === "light" || savedMode === "dark") setColorMode(savedMode);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const selectTheme = (next: OwnerThemeId) => {
    setThemeId(next);
    setThemeMenuOpen(false);
    try {
      localStorage.setItem("naveen_manager_theme", next);
    } catch {
      // Ignore storage failures
    }
    showToast(`Theme switched to ${getGlassTheme(next, colorMode).name}`);
  };

  const toggleColorMode = () => {
    const next: ColorMode = colorMode === "dark" ? "light" : "dark";
    setColorMode(next);
    try {
      localStorage.setItem("naveen_ui_mode", next);
    } catch {
      // Ignore storage failures
    }
    showToast(`Switched to ${next === "light" ? "Daylight" : "Dark"} mode`);
  };

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setThemeMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 1s live elapsed clock
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadBootstrap = useCallback(
    async (authToken: string) => {
      if (bootstrapInFlightRef.current) {
        return bootstrapInFlightRef.current;
      }
      const run = (async () => {
        try {
          const res = await apiFetch<BootstrapData>(
            `/api/manager/bootstrap?baseUrl=${encodeURIComponent(window.location.origin)}`,
            { token: authToken }
          );
          setData(res);
          setLoadError("");
          setSelectedTableId((prev) => prev || res.tables[0]?.id || null);
        } catch (err) {
          const status = (err as Error & { status?: number })?.status;
          if (status === 401 || status === 403) {
            localStorage.removeItem("naveen_staff_token");
            localStorage.removeItem("naveen_staff_user");
            router.replace("/manager/login");
            return;
          }
          setLoadError(
            err instanceof Error
              ? err.message
              : "Could not reach backend server. Ensure the backend API is running."
          );
        } finally {
          bootstrapInFlightRef.current = null;
        }
      })();
      bootstrapInFlightRef.current = run;
      return run;
    },
    [router]
  );

  const scheduleBootstrapRefresh = useCallback(
    (authToken: string) => {
      if (bootstrapTimerRef.current) {
        window.clearTimeout(bootstrapTimerRef.current);
      }
      bootstrapTimerRef.current = window.setTimeout(() => {
        bootstrapTimerRef.current = null;
        loadBootstrap(authToken).catch(() => {});
      }, 180);
    },
    [loadBootstrap]
  );

  // Auth check on mount
  useEffect(() => {
    const storedToken = localStorage.getItem("naveen_staff_token");
    const storedUser = localStorage.getItem("naveen_staff_user");
    if (!storedToken || !storedUser) {
      router.replace("/manager/login");
      return;
    }
    try {
      const parsed = JSON.parse(storedUser) as StaffUser;
      setToken(storedToken);
      setUser(parsed);
      loadBootstrap(storedToken);
    } catch {
      router.replace("/manager/login");
    }
  }, [loadBootstrap, router]);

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
      scheduleBootstrapRefresh(token);
    });

    socket.on("order:updated", () => scheduleBootstrapRefresh(token));
    socket.on("table:updated", () => scheduleBootstrapRefresh(token));
    socket.on("session:updated", () => scheduleBootstrapRefresh(token));
    socket.on("menu:updated", () => scheduleBootstrapRefresh(token));

    socket.on("service:requested", (req: ServiceRequest) => {
      if (soundEnabled) playAlertChime("waiter");
      showToast(`Alert from Table ${req.table?.number || "?"}: ${req.reason || req.type}`);
      scheduleBootstrapRefresh(token);
    });
    socket.on("service:updated", () => scheduleBootstrapRefresh(token));

    const poll = setInterval(() => {
      loadBootstrap(token).catch(() => {});
    }, 15000);

    return () => {
      clearInterval(poll);
      if (bootstrapTimerRef.current) window.clearTimeout(bootstrapTimerRef.current);
      socket.disconnect();
    };
  }, [token, user, soundEnabled, loadBootstrap, scheduleBootstrapRefresh, showToast]);

  // Switch tabs with GSAP Flip snapshot across the 4 operational views
  const switchTab = useCallback(
    (next: PortalTab) => {
      if (next === tab) return;
      if (isFlipTab(tab) && isFlipTab(next) && gridRef.current) {
        const targets = gridRef.current.querySelectorAll("[data-flip-id]");
        if (targets.length > 0) {
          flipStateRef.current = Flip.getState(targets);
        }
      } else {
        flipStateRef.current = null;
      }
      setTab(next);
    },
    [tab]
  );

  // Execute GSAP Flip morph when active operational view updates
  useLayoutEffect(() => {
    const state = flipStateRef.current;
    if (!state || !gridRef.current) return;
    flipStateRef.current = null;

    const anim = Flip.from(state, {
      duration: 0.18,
      ease: "power2.out",
      scale: true,
      prune: true,
      onComplete: () => {
        gsap.set("[data-flip-id]", { clearProps: "transform" });
      },
    });

    return () => {
      anim.kill();
    };
  }, [tab]);

  const handleManualRefresh = async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      await loadBootstrap(token);
      showToast("Floor state synchronized");
    } finally {
      setRefreshing(false);
    }
  };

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
    setData((prev) =>
      prev
        ? {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId ? { ...o, status: status as Order["status"] } : o
            ),
          }
        : prev
    );
    showToast(`Order marked ${status}`);
    try {
      await apiFetch(`/api/manager/orders/${orderId}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status, cancelReason: reason }),
      });
      scheduleBootstrapRefresh(token);
    } catch (err) {
      scheduleBootstrapRefresh(token);
      showToast(err instanceof Error ? err.message : "Could not update order status");
    }
  };

  const handleAlertAction = async (alertId: string, status: "ACKNOWLEDGED" | "RESOLVED") => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, status } : a)),
          }
        : prev
    );
    showToast(`Alert ${status.toLowerCase()}`);
    try {
      await apiFetch(`/api/manager/alerts/${alertId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status }),
      });
      scheduleBootstrapRefresh(token);
    } catch (err) {
      scheduleBootstrapRefresh(token);
      showToast(err instanceof Error ? err.message : "Could not update alert");
    }
  };

  const handleMarkCashPaid = async (sessionId: string) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            activeSessions: prev.activeSessions.map((sess) =>
              sess.id === sessionId ? { ...sess, status: "PAID" } : sess
            ),
          }
        : prev
    );
    showToast("Cash payment marked received & session settled!");
    try {
      await apiFetch(`/api/manager/sessions/${sessionId}/mark-cash-paid`, {
        method: "POST",
        token,
      });
      scheduleBootstrapRefresh(token);
    } catch (err) {
      scheduleBootstrapRefresh(token);
      showToast(err instanceof Error ? err.message : "Could not settle cash payment");
    }
  };

  const handleResetTable = async (tableId: string) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            tables: prev.tables.map((t) =>
              t.id === tableId ? { ...t, status: "FREE", activeSession: null } : t
            ),
          }
        : prev
    );
    showToast("Table marked Free for next guests");
    try {
      await apiFetch(`/api/manager/tables/${tableId}/reset`, {
        method: "POST",
        token,
      });
      scheduleBootstrapRefresh(token);
    } catch (err) {
      scheduleBootstrapRefresh(token);
      showToast(err instanceof Error ? err.message : "Could not reset table");
    }
  };

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountTarget) return;
    try {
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not apply discount");
    }
  };

  const handleRefund = async (paymentId: string) => {
    try {
      await apiFetch(`/api/manager/payments/${paymentId}/refund`, {
        method: "POST",
        token,
      });
      showToast("Payment marked refunded");
      await loadBootstrap(token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not refund payment");
    }
  };

  // Derived operational metrics (safe before data loads via optional chaining)
  const metrics = useMemo(() => {
    const tables = data?.tables ?? [];
    const orders = data?.orders ?? [];
    const alerts = data?.alerts ?? [];
    const sessions = data?.activeSessions ?? [];

    const activeOrders = orders.filter((o) =>
      ["RECEIVED", "ACCEPTED", "PREPARING", "READY"].includes(o.status)
    );
    const completedOrders = orders.filter(
      (o) => o.status === "SERVED" || o.status === "CANCELLED"
    );
    const pendingAlerts = alerts.filter((a) => a.status !== "RESOLVED");
    const resolvedAlerts = alerts.filter((a) => a.status === "RESOLVED");

    const billableOpenSessions = sessions.filter(
      (sess) => sess.orders.some((o) => o.status !== "CANCELLED") || sess.total > 0
    );

    const occupiedTables = tables.filter((t) => t.status !== "FREE");
    const freeTables = tables.filter((t) => t.status === "FREE");
    const occupancyPct =
      tables.length > 0 ? Math.round((occupiedTables.length / tables.length) * 100) : 0;

    const openBillTotal = billableOpenSessions.reduce((sum, sess) => sum + (sess.total || 0), 0);
    const cashPendingCount = billableOpenSessions.filter(
      (sess) => sess.status === "PAYMENT_CASH_PENDING"
    ).length;

    const totalRevenueVisible = orders
      .filter((o) => o.status !== "CANCELLED")
      .reduce((sum, o) => sum + (o.subtotal || 0) + (o.taxAmount || 0), 0);

    // Build 8-bucket hourly order spline
    const buckets = new Map<string, number>();
    const now = new Date();
    for (let i = 7; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 3600000);
      const hr = `${d.getHours().toString().padStart(2, "0")}:00`;
      buckets.set(hr, 0);
    }
    for (const o of orders) {
      if (o.status === "CANCELLED") continue;
      const d = new Date(o.createdAt);
      const hr = `${d.getHours().toString().padStart(2, "0")}:00`;
      if (buckets.has(hr)) buckets.set(hr, (buckets.get(hr) || 0) + 1);
    }
    const hourlyOrderSeries = Array.from(buckets.entries()).map(([label, value]) => ({
      label,
      value,
    }));

    const orderSparkline = hourlyOrderSeries.map((v) => v.value);
    const tableSparkline = tables
      .slice(0, 8)
      .map((t) => t.activeSession?.total || (t.status === "FREE" ? 0 : 120));
    const alertSparkline = [
      pendingAlerts.filter((a) => a.type === "CALL_WAITER").length,
      pendingAlerts.filter((a) => a.type === "REQUEST_BILL").length,
      pendingAlerts.filter((a) => a.type === "CASH_PAYMENT").length,
      pendingAlerts.filter((a) => a.type === "REQUEST_ITEMS").length,
      resolvedAlerts.length,
    ];
    const billSparkline = billableOpenSessions.slice(0, 8).map((sess) => sess.total || 0);

    const statusMix = [
      {
        label: "Received",
        value: orders.filter((o) => o.status === "RECEIVED").length,
        color: isLight ? "#D97706" : "#FBBF24",
      },
      {
        label: "Cooking",
        value: orders.filter((o) => o.status === "ACCEPTED" || o.status === "PREPARING").length,
        color: theme.accentHex,
      },
      {
        label: "Ready",
        value: orders.filter((o) => o.status === "READY").length,
        color: isLight ? "#059669" : "#34D399",
      },
      {
        label: "Served",
        value: orders.filter((o) => o.status === "SERVED").length,
        color: theme.secondaryHex,
      },
    ];

    const floorMix = [
      {
        label: "Free",
        value: freeTables.length,
        color: isLight ? "#059669" : "#34D399",
      },
      {
        label: "Dining",
        value: tables.filter((t) => t.status === "OCCUPIED" || t.status === "ORDER_PLACED").length,
        color: theme.accentHex,
      },
      {
        label: "Billing / Paid",
        value: tables.filter((t) => t.status === "WAITING_FOR_BILL" || t.status === "PAID").length,
        color: isLight ? "#D97706" : "#FBBF24",
      },
    ];

    const alertMix = [
      {
        label: "Waiter Call",
        value: pendingAlerts.filter((a) => a.type === "CALL_WAITER").length,
        color: isLight ? "#E11D48" : "#FB7185",
      },
      {
        label: "Bill Req",
        value: pendingAlerts.filter((a) => a.type === "REQUEST_BILL").length,
        color: isLight ? "#D97706" : "#FBBF24",
      },
      {
        label: "Cash",
        value: pendingAlerts.filter((a) => a.type === "CASH_PAYMENT").length,
        color: isLight ? "#059669" : "#34D399",
      },
      {
        label: "Items",
        value: pendingAlerts.filter((a) => a.type === "REQUEST_ITEMS").length,
        color: theme.secondaryHex,
      },
    ];

    const billMix = [
      {
        label: "Open Bills",
        value: billableOpenSessions.filter(
          (sess) => sess.status === "OPEN" || sess.status === "BILL_REQUESTED"
        ).length,
        color: theme.accentHex,
      },
      {
        label: "Cash Pending",
        value: cashPendingCount,
        color: isLight ? "#D97706" : "#FBBF24",
      },
      {
        label: "Paid / Settled",
        value: billableOpenSessions.filter((sess) => sess.status === "PAID").length,
        color: isLight ? "#059669" : "#34D399",
      },
    ];

    return {
      activeOrders,
      completedOrders,
      pendingAlerts,
      resolvedAlerts,
      billableOpenSessions,
      occupiedTables,
      freeTables,
      occupancyPct,
      openBillTotal,
      cashPendingCount,
      totalRevenueVisible,
      hourlyOrderSeries,
      orderSparkline,
      tableSparkline,
      alertSparkline,
      billSparkline,
      statusMix,
      floorMix,
      alertMix,
      billMix,
    };
  }, [data, theme.accentHex, theme.secondaryHex, isLight]);

  if (!data || !user) {
    return (
      <div
        className={`min-h-screen flex flex-col items-center justify-center p-6 transition-colors duration-300 ${s.rootText}`}
        style={{ background: theme.canvasBg }}
      >
        {loadError ? (
          <div className={`${s.pane} max-w-md w-full p-7 text-center space-y-4`}>
            <WifiOff className="h-8 w-8 text-amber-500 mx-auto" />
            <h2 className={`text-base font-bold ${s.headingText}`}>Connection Interrupted</h2>
            <p className={`text-xs leading-relaxed ${s.mutedText}`}>{loadError}</p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  if (token) loadBootstrap(token).catch((e) => setLoadError(String(e)));
                }}
                className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${theme.ctaCls}`}
              >
                Retry Connection
              </button>
              <Link
                href="/manager/login"
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${s.ghostBtn}`}
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Sparkles className="h-6 w-6 animate-pulse" style={{ color: theme.accentHex }} />
            <p className={`text-xs font-semibold tracking-widest uppercase ${s.mutedText}`}>
              Synchronizing Floor Operations Suite…
            </p>
          </div>
        )}
      </div>
    );
  }

  const isOwnerOrManager = user.role === "OWNER" || user.role === "MANAGER";
  const canBill = isOwnerOrManager || user.role === "CASHIER" || user.role === "WAITER";
  const canReports = isOwnerOrManager || user.role === "CASHIER";

  const filteredActiveOrders = metrics.activeOrders.filter(
    (o) => orderStatusFilter === "ALL" || o.status === orderStatusFilter
  );

  const areas = Array.from(new Set(data.tables.map((t) => t.area || "Main Hall")));
  const visibleTables = data.tables.filter(
    (t) => areaFilter === "ALL" || (t.area || "Main Hall") === areaFilter
  );
  const selectedTable =
    data.tables.find((t) => t.id === selectedTableId) || visibleTables[0] || null;

  const overviewNav: Array<{
    id: OverviewTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    badge?: number;
    alertPulse?: boolean;
  }> = [
    {
      id: "orders",
      label: "Live Orders",
      icon: Flame,
      visible: true,
      badge: metrics.activeOrders.length,
    },
    {
      id: "floor",
      label: "Table Floor",
      icon: LayoutGrid,
      visible: true,
      badge: metrics.occupiedTables.length,
    },
    {
      id: "alerts",
      label: "Guest Alerts",
      icon: Bell,
      visible: true,
      badge: metrics.pendingAlerts.length,
      alertPulse: metrics.pendingAlerts.length > 0,
    },
    {
      id: "billing",
      label: "Billing & Cash",
      icon: CreditCard,
      visible: canBill,
      badge: metrics.billableOpenSessions.length,
    },
  ];

  const studioNav: Array<{
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: "menu", label: "Menu Studio", icon: UtensilsCrossed, visible: isOwnerOrManager },
    { id: "tables", label: "Tables & QR", icon: QrCode, visible: isOwnerOrManager },
    { id: "gps", label: "GPS Guard", icon: MapPin, visible: isOwnerOrManager },
    { id: "kds_lock", label: "KDS Lock", icon: Lock, visible: isOwnerOrManager },
    { id: "scratch_cards", label: "Scratch Cards", icon: Ticket, visible: isOwnerOrManager },
    { id: "customers", label: "Customers", icon: Users, visible: canReports },
    { id: "reports", label: "Reports", icon: Receipt, visible: canReports },
  ];

  const allPermittedNav = [
    ...overviewNav.filter((n) => n.visible),
    ...studioNav.filter((n) => n.visible),
  ];

  const tableGlassStyle = (status: TableInfo["status"]) => {
    if (isLight) {
      switch (status) {
        case "FREE":
          return "border-emerald-300 bg-emerald-50/90 text-emerald-950 hover:bg-emerald-100/90";
        case "OCCUPIED":
          return "border-sky-300 bg-sky-50/90 text-sky-950 hover:bg-sky-100/90";
        case "ORDER_PLACED":
          return "border-orange-300 bg-orange-50/90 text-orange-950 hover:bg-orange-100/90";
        case "WAITING_FOR_BILL":
          return "border-amber-300 bg-amber-50/95 text-amber-950 hover:bg-amber-100/95";
        case "PAID":
          return "border-violet-300 bg-violet-50/90 text-violet-950 hover:bg-violet-100/90";
      }
    }
    switch (status) {
      case "FREE":
        return "border-emerald-400/30 bg-emerald-500/[0.08] text-emerald-100 hover:bg-emerald-500/[0.14]";
      case "OCCUPIED":
        return "border-cyan-400/35 bg-cyan-500/[0.10] text-cyan-100 hover:bg-cyan-500/[0.16]";
      case "ORDER_PLACED":
        return "border-orange-400/40 bg-orange-500/[0.12] text-orange-100 hover:bg-orange-500/[0.18]";
      case "WAITING_FOR_BILL":
        return "border-amber-300/45 bg-amber-400/[0.13] text-amber-100 hover:bg-amber-400/[0.20]";
      case "PAID":
        return "border-violet-400/40 bg-violet-500/[0.12] text-violet-100 hover:bg-violet-500/[0.18]";
    }
  };

  const orderStatusPill = (status: Order["status"]) => {
    if (isLight) {
      switch (status) {
        case "RECEIVED":
          return "border-amber-300 bg-amber-100/80 text-amber-900";
        case "ACCEPTED":
          return "border-sky-300 bg-sky-100/80 text-sky-900";
        case "PREPARING":
          return "border-orange-300 bg-orange-100/80 text-orange-900";
        case "READY":
          return "border-emerald-300 bg-emerald-100/80 text-emerald-900";
        case "SERVED":
          return "border-slate-300 bg-slate-100 text-slate-800";
        case "CANCELLED":
          return "border-rose-300 bg-rose-100/80 text-rose-900";
      }
    }
    switch (status) {
      case "RECEIVED":
        return "border-amber-300/35 bg-amber-400/15 text-amber-200";
      case "ACCEPTED":
        return "border-cyan-300/35 bg-cyan-400/15 text-cyan-200";
      case "PREPARING":
        return "border-orange-300/35 bg-orange-400/15 text-orange-200";
      case "READY":
        return "border-emerald-300/35 bg-emerald-400/15 text-emerald-200";
      case "SERVED":
        return "border-white/15 bg-white/10 text-slate-200";
      case "CANCELLED":
        return "border-rose-400/35 bg-rose-500/15 text-rose-200";
    }
  };

  const tabHeaderMeta: Record<PortalTab, { title: string; subtitle: string }> = {
    orders: {
      title: "Live Kitchen & Floor Queue",
      subtitle: "Accept incoming table rounds, coordinate prep times, and dispatch ready trays.",
    },
    floor: {
      title: "Live Dining Floor & Table Inspector",
      subtitle:
        "Monitor table occupancy, running checks, guest login status, and instant cash resets.",
    },
    alerts: {
      title: "Guest Service Alerts & Requests",
      subtitle: "Real-time waiter calls, cutlery requests, bill prompts, and cash settlement signals.",
    },
    billing: {
      title: "Open Bills & Payment Settlement",
      subtitle:
        "Collect table cash, apply manager discounts, inspect WhatsApp bills, or free tables.",
    },
    menu: {
      title: "Menu Studio",
      subtitle: "Manage categories, pricing, variants, dietary tags, and live item availability.",
    },
    tables: {
      title: "Tables & QR Generator",
      subtitle: "Create floor areas, issue signed QR codes, and download table cards.",
    },
    gps: {
      title: "GPS Geofence Guard",
      subtitle:
        "Protect tables against remote fake orders with dining-radius coordinate verification.",
    },
    kds_lock: {
      title: "KDS PIN & Password Lock",
      subtitle: "Protect Kitchen Display (/kds) so unauthorized users cannot view or open kitchen tickets.",
    },
    customers: {
      title: "Registered Customers & Order History",
      subtitle: "Inspect registered dine-in guests, repeat visits, lifetime spend, and full dish history.",
    },
    scratch_cards: {
      title: "Scratch Cards & Check-In Club",
      subtitle: "Manage daily check-in goals, prize dishes, VIP bonus cards, and redemptions.",
    },
    reports: {
      title: "Shift Revenue & Export Reports",
      subtitle: "Inspect daily collections, top dishes, and shift closing figures.",
    },
  };

  const filteredCmdTabs = allPermittedNav.filter((n) =>
    n.label.toLowerCase().includes(cmdQuery.trim().toLowerCase())
  );

  const kpiCards = (() => {
    const greenStroke = isLight ? "#059669" : "#34D399";
    const amberStroke = isLight ? "#D97706" : "#FBBF24";
    const roseStroke = isLight ? "#E11D48" : "#FB7185";

    if (tab === "floor") {
      return [
        {
          id: "kpi-1",
          label: "Total Tables",
          value: data.tables.length,
          mode: "number" as const,
          suffix: "",
          sub: `${areas.length} dining zones`,
          spark: metrics.tableSparkline,
          stroke: theme.accentHex,
        },
        {
          id: "kpi-2",
          label: "Free & Ready",
          value: metrics.freeTables.length,
          mode: "number" as const,
          suffix: "",
          sub: "Available for walk-ins",
          spark: [
            metrics.freeTables.length,
            Math.max(1, metrics.freeTables.length),
            data.tables.length,
          ],
          stroke: greenStroke,
        },
        {
          id: "kpi-3",
          label: "Busy / Occupied",
          value: metrics.occupiedTables.length,
          mode: "number" as const,
          suffix: "",
          sub: `${metrics.billableOpenSessions.length} active open checks`,
          spark: metrics.billSparkline,
          stroke: theme.secondaryHex,
        },
        {
          id: "kpi-4",
          label: "Floor Occupancy",
          value: metrics.occupancyPct,
          mode: "number" as const,
          suffix: "%",
          sub: `${metrics.occupiedTables.length} of ${data.tables.length} occupied`,
          spark: [20, 45, 65, metrics.occupancyPct || 15],
          stroke: amberStroke,
        },
      ];
    }

    if (tab === "alerts") {
      return [
        {
          id: "kpi-1",
          label: "Pending Alerts",
          value: metrics.pendingAlerts.length,
          mode: "number" as const,
          suffix: "",
          sub: metrics.pendingAlerts.length > 0 ? "Needs staff response" : "All guests attended",
          spark: metrics.alertSparkline,
          stroke: roseStroke,
        },
        {
          id: "kpi-2",
          label: "Waiter Calls",
          value: metrics.pendingAlerts.filter((a) => a.type === "CALL_WAITER").length,
          mode: "number" as const,
          suffix: "",
          sub: "Table assistance signals",
          spark: [1, 2, 1, metrics.pendingAlerts.filter((a) => a.type === "CALL_WAITER").length],
          stroke: theme.accentHex,
        },
        {
          id: "kpi-3",
          label: "Bill & Cash Prompts",
          value: metrics.pendingAlerts.filter(
            (a) => a.type === "REQUEST_BILL" || a.type === "CASH_PAYMENT"
          ).length,
          mode: "number" as const,
          suffix: "",
          sub: "Check settlement requests",
          spark: [0, 1, 2, metrics.cashPendingCount],
          stroke: amberStroke,
        },
        {
          id: "kpi-4",
          label: "Resolved Alerts",
          value: metrics.resolvedAlerts.length,
          mode: "number" as const,
          suffix: "",
          sub: "Completed this shift",
          spark: [2, 4, 6, Math.max(1, metrics.resolvedAlerts.length)],
          stroke: greenStroke,
        },
      ];
    }

    if (tab === "billing") {
      return [
        {
          id: "kpi-1",
          label: "Open Check Value",
          value: metrics.openBillTotal,
          mode: "inr" as const,
          suffix: "",
          sub: `Across ${metrics.billableOpenSessions.length} active sessions`,
          spark: metrics.billSparkline,
          stroke: theme.accentHex,
        },
        {
          id: "kpi-2",
          label: "Open Table Bills",
          value: metrics.billableOpenSessions.length,
          mode: "number" as const,
          suffix: "",
          sub: "Billable checks live",
          spark: [1, 2, metrics.billableOpenSessions.length || 1],
          stroke: theme.secondaryHex,
        },
        {
          id: "kpi-3",
          label: "Cash Pending",
          value: metrics.cashPendingCount,
          mode: "number" as const,
          suffix: "",
          sub: "Awaiting cash pickup",
          spark: [0, 1, metrics.cashPendingCount],
          stroke: amberStroke,
        },
        {
          id: "kpi-4",
          label: "Shift Order Volume",
          value: metrics.totalRevenueVisible,
          mode: "inr" as const,
          suffix: "",
          sub: "Non-cancelled order value",
          spark: metrics.orderSparkline,
          stroke: greenStroke,
        },
      ];
    }

    return [
      {
        id: "kpi-1",
        label: "Active Kitchen Rounds",
        value: metrics.activeOrders.length,
        mode: "number" as const,
        suffix: "",
        sub: `${data.orders.filter((o) => o.status === "RECEIVED").length} new incoming`,
        spark: metrics.orderSparkline,
        stroke: theme.accentHex,
      },
      {
        id: "kpi-2",
        label: "Ready to Serve",
        value: data.orders.filter((o) => o.status === "READY").length,
        mode: "number" as const,
        suffix: "",
        sub: `${data.orders.filter((o) => o.status === "PREPARING").length} currently cooking`,
        spark: [
          data.orders.filter((o) => o.status === "RECEIVED").length,
          data.orders.filter((o) => o.status === "PREPARING").length,
          data.orders.filter((o) => o.status === "READY").length,
        ],
        stroke: greenStroke,
      },
      {
        id: "kpi-3",
        label: "Busy Tables",
        value: metrics.occupiedTables.length,
        mode: "number" as const,
        suffix: `/${data.tables.length}`,
        sub: `${metrics.occupancyPct}% floor utilization`,
        spark: metrics.tableSparkline,
        stroke: theme.secondaryHex,
      },
      {
        id: "kpi-4",
        label: "Pending Guest Alerts",
        value: metrics.pendingAlerts.length,
        mode: "number" as const,
        suffix: "",
        sub: `${metrics.billableOpenSessions.length} open bills live`,
        spark: metrics.alertSparkline,
        stroke: metrics.pendingAlerts.length > 0 ? roseStroke : greenStroke,
      },
    ];
  })();

  const subtleCardBg = isLight
    ? "border-slate-200 bg-slate-50/80"
    : "border-white/[0.08] bg-black/25";
  const dashedEmptyCls = isLight
    ? "border-slate-300 bg-white/50"
    : "border-white/15 bg-black/20";

  return (
    <div
      className={`relative min-h-screen transition-colors duration-300 selection:bg-indigo-500/25 ${s.rootText}`}
      style={{ background: theme.canvasBg }}
    >
      {/* Dynamic 5-Theme Ambient Mesh Spheres + Radial Dot Grid */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className={`animate-aurora absolute -top-40 -left-32 h-[560px] w-[560px] rounded-full blur-[150px] transition-colors duration-700 ${theme.blob1}`}
        />
        <div
          className={`animate-aurora absolute top-[18%] -right-40 h-[520px] w-[520px] rounded-full blur-[160px] transition-colors duration-700 ${theme.blob2}`}
          style={{ animationDelay: "-5s" }}
        />
        <div
          className={`animate-aurora absolute -bottom-44 left-[28%] h-[480px] w-[480px] rounded-full blur-[160px] transition-colors duration-700 ${theme.blob3}`}
          style={{ animationDelay: "-9s" }}
        />
        <div
          className={`absolute inset-0 ${s.dotGridOpacity}`}
          style={{
            backgroundImage: `radial-gradient(${s.dotGridColor} 1px, transparent 1px)`,
            backgroundSize: "28px 28px",
          }}
        />
      </div>

      {/* Main App Shell */}
      <div className="relative z-10 flex min-h-screen">
        {/* Desktop Frosted Left Sidebar */}
        <aside className={`hidden lg:flex w-[260px] shrink-0 flex-col justify-between p-5 ${s.sidebar}`}>
          <div className="space-y-6">
            {/* Brand Header */}
            <div className="flex items-center gap-3 px-1">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${theme.accentGradient} text-white font-black shadow-lg`}
              >
                <UtensilsCrossed className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className={`truncate text-sm font-extrabold tracking-tight ${s.headingText}`}>
                  {data.restaurant.name}
                </div>
                <div
                  className="text-[10px] font-bold uppercase tracking-[0.18em]"
                  style={{ color: theme.accentHex }}
                >
                  {user.role} Console
                </div>
              </div>
            </div>

            {/* Cmd+K Search Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs ${s.ghostBtn}`}
            >
              <span className="flex items-center gap-2">
                <Search className={`h-3.5 w-3.5 ${s.mutedText}`} />
                <span>Quick jump…</span>
              </span>
              <span
                className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                  isLight
                    ? "border-slate-300 bg-slate-100 text-slate-600"
                    : "border-white/15 bg-black/30 text-slate-400"
                }`}
              >
                <Command className="h-2.5 w-2.5" /> K
              </span>
            </button>

            {/* Live Operations Overview Tabs (GSAP FLIP Enabled) */}
            <div className="space-y-1.5">
              <div
                className={`px-2 text-[10px] font-bold uppercase tracking-[0.2em] ${s.subtleText}`}
              >
                Overview
              </div>
              {overviewNav
                .filter((n) => n.visible)
                .map((n) => {
                  const Icon = n.icon;
                  const active = tab === n.id;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => switchTab(n.id)}
                      className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-semibold border transition-all duration-200 ${
                        active
                          ? theme.activeNavCls
                          : `border-transparent ${s.mutedText} ${
                              isLight
                                ? "hover:bg-slate-200/55 hover:text-slate-950"
                                : "hover:bg-white/[0.05] hover:text-slate-100"
                            }`
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        <span>{n.label}</span>
                      </span>
                      {typeof n.badge === "number" && n.badge > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            n.alertPulse
                              ? "bg-rose-500 text-white animate-pulse"
                              : `border ${theme.badgeCls}`
                          }`}
                        >
                          {n.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>

            {/* Studio & Management Tabs */}
            {studioNav.some((n) => n.visible) && (
              <div className="space-y-1.5">
                <div
                  className={`px-2 text-[10px] font-bold uppercase tracking-[0.2em] ${s.subtleText}`}
                >
                  Studio &amp; Ops
                </div>
                {studioNav
                  .filter((n) => n.visible)
                  .map((n) => {
                    const Icon = n.icon;
                    const active = tab === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => switchTab(n.id)}
                        className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-semibold border transition-all duration-200 ${
                          active
                            ? theme.activeNavCls
                            : `border-transparent ${s.mutedText} ${
                                isLight
                                  ? "hover:bg-slate-200/55 hover:text-slate-950"
                                  : "hover:bg-white/[0.05] hover:text-slate-100"
                              }`
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4" />
                          <span>{n.label}</span>
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Sidebar Bottom Links + Profile Footer */}
          <div className={`space-y-2.5 border-t pt-4 ${s.divider}`}>
            {user.role === "OWNER" && (
              <Link
                href="/owner"
                className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
                  isLight
                    ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "border-amber-300/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                }`}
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
              className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${s.ghostBtn}`}
            >
              <span className="flex items-center gap-2">
                <ChefHat className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
                <span>Kitchen Display</span>
              </span>
              <ArrowUpRight className={`h-3.5 w-3.5 ${s.mutedText}`} />
            </Link>

            <div className={`${s.tile} flex items-center justify-between px-3 py-2.5`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${theme.accentGradient} text-xs font-black text-white shadow`}
                >
                  {(user.name || "S").slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className={`truncate text-xs font-bold ${s.headingText}`}>{user.name}</div>
                  <div className={`truncate text-[10px] ${s.mutedText}`}>{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className={`rounded-lg p-1.5 transition ${
                  isLight
                    ? "text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                    : "text-slate-400 hover:bg-rose-500/15 hover:text-rose-200"
                }`}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Frosted Utility Header */}
          <header className={`sticky top-0 z-30 px-4 sm:px-7 py-3.5 ${s.header}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${theme.accentGradient} text-white font-black shadow`}
                >
                  <UtensilsCrossed className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h1
                      className={`truncate text-base sm:text-lg font-extrabold tracking-tight ${s.headingText}`}
                    >
                      {tabHeaderMeta[tab].title}
                    </h1>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                        connected
                          ? isLight
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                          : isLight
                            ? "border-rose-300 bg-rose-50 text-rose-800"
                            : "border-rose-400/30 bg-rose-500/15 text-rose-200"
                      }`}
                    >
                      {connected ? (
                        <Wifi className="h-3 w-3" />
                      ) : (
                        <WifiOff className="h-3 w-3" />
                      )}
                      {connected ? "Live Sync" : "Reconnecting"}
                    </span>
                  </div>
                  <p className={`hidden sm:block truncate text-xs mt-0.5 ${s.mutedText}`}>
                    {tabHeaderMeta[tab].subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStaffOrderOpen(true)}
                  className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${theme.ctaCls}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Order for Table</span>
                </button>

                {/* Light / Dark Mode Toggle */}
                <button
                  type="button"
                  onClick={toggleColorMode}
                  title={isLight ? "Switch to Dark Mode" : "Switch to Light Mode"}
                  className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold ${s.ghostBtn}`}
                >
                  {isLight ? (
                    <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  <span className="hidden sm:inline">{isLight ? "Dark" : "Light"}</span>
                </button>

                {/* 5-Theme Ambient Glass Switcher */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setThemeMenuOpen((p) => !p)}
                    className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold ${s.ghostBtn}`}
                    title="Switch ambient color palette"
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full bg-gradient-to-r ${theme.swatch} border ${
                        isLight ? "border-slate-300" : "border-white/40"
                      }`}
                    />
                    <Palette className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{theme.name}</span>
                  </button>

                  {themeMenuOpen && (
                    <div className={`absolute right-0 mt-2 w-60 p-2 z-50 ${s.popover}`}>
                      <div
                        className={`px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] ${s.mutedText}`}
                      >
                        Color Palette ({isLight ? "Light" : "Dark"})
                      </div>
                      {(Object.keys(OWNER_THEMES) as OwnerThemeId[]).map((id) => {
                        const tCfg = getGlassTheme(id, colorMode);
                        const active = id === themeId;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => selectTheme(id)}
                            className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                              active
                                ? isLight
                                  ? "bg-slate-100 text-slate-950"
                                  : "bg-white/12 text-white"
                                : isLight
                                  ? "text-slate-700 hover:bg-slate-100/70"
                                  : "text-slate-300 hover:bg-white/[0.06]"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className={`h-3.5 w-3.5 rounded-full bg-gradient-to-r ${tCfg.swatch} border ${
                                  isLight ? "border-slate-300" : "border-white/30"
                                }`}
                              />
                              <span>{tCfg.name}</span>
                            </span>
                            {active && (
                              <Check
                                className={`h-3.5 w-3.5 ${
                                  isLight ? "text-emerald-600" : "text-emerald-300"
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Sound Toggle */}
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  title={soundEnabled ? "Mute alert chimes" : "Enable alert chimes"}
                  className={`rounded-2xl p-2 ${s.ghostBtn}`}
                >
                  {soundEnabled ? (
                    <Volume2
                      className={`h-4 w-4 ${isLight ? "text-emerald-600" : "text-emerald-300"}`}
                    />
                  ) : (
                    <VolumeX className={`h-4 w-4 ${s.mutedText}`} />
                  )}
                </button>

                {/* Manual Refresh */}
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  title="Sync floor state"
                  className={`rounded-2xl p-2 ${s.ghostBtn}`}
                >
                  <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                </button>

                {/* Mobile KDS & Sign Out shortcuts */}
                <Link
                  href="/kds"
                  className={`lg:hidden rounded-2xl p-2 ${s.ghostBtn}`}
                  title="Kitchen Display"
                >
                  <ChefHat className="h-4 w-4" />
                </Link>
                {user.role === "OWNER" && (
                  <Link
                    href="/owner"
                    className={`lg:hidden rounded-2xl border p-2 ${
                      isLight
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-amber-300/25 bg-amber-400/10 text-amber-200"
                    }`}
                    title="Owner Suite"
                  >
                    <Crown className="h-4 w-4" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`lg:hidden rounded-2xl p-2 ${s.ghostBtn}`}
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Mobile Horizontal Scrollable Tab Strip */}
            <div className={`mt-3 flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 ${s.scrollCls}`}>
              {allPermittedNav.map((n) => {
                const Icon = n.icon;
                const active = tab === n.id;
                const badge = "badge" in n ? n.badge : undefined;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => switchTab(n.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                      active ? theme.activeNavCls : s.ghostBtn
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{n.label}</span>
                    {typeof badge === "number" && badge > 0 && (
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${theme.badgeCls}`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="flex-1 p-4 sm:p-6 lg:p-7 space-y-6">
            {!connected && (
              <div
                className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs ${
                  isLight
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-amber-400/30 bg-amber-500/10 text-amber-100"
                }`}
              >
                <span className="flex items-center gap-2 font-medium">
                  <WifiOff
                    className={`h-4 w-4 ${isLight ? "text-amber-600" : "text-amber-300"}`}
                  />
                  Live socket disconnected — fallback polling every 10s is active.
                </span>
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    isLight
                      ? "bg-amber-200/80 text-amber-950 hover:bg-amber-300"
                      : "bg-amber-300/20 text-amber-100 hover:bg-amber-300/30"
                  }`}
                >
                  Reconnect
                </button>
              </div>
            )}

            {/* GSAP FLIP Bento Workspace for the 4 Overview Tabs */}
            {isFlipTab(tab) && (
              <div ref={gridRef} className="space-y-5">
                {/* Row 1: 4 Morphing KPI Glass Panes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  {kpiCards.map((k) => (
                    <div
                      key={k.id}
                      data-flip-id={k.id}
                      className={`${s.pane} p-5 flex flex-col justify-between gap-3`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-[0.14em] ${s.mutedText}`}
                        >
                          {k.label}
                        </span>
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: k.stroke }}
                        />
                      </div>

                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <div
                            className={`text-2xl sm:text-3xl font-black tracking-tight ${s.headingText}`}
                          >
                            <AnimatedMetric value={k.value} mode={k.mode} suffix={k.suffix} />
                          </div>
                          <div className={`text-[11px] mt-1 ${s.mutedText}`}>{k.sub}</div>
                        </div>
                        <div className="w-24 shrink-0">
                          <GlassSparkline values={k.spark} stroke={k.stroke} height={36} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Row 2: Main Interactive Workbench + Side Telemetry Pane */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left / Primary Pane */}
                  <div
                    data-flip-id="main-chart"
                    className={`${s.pane} p-5 sm:p-6 ${
                      tab === "floor"
                        ? "lg:col-span-7"
                        : tab === "alerts"
                          ? "lg:col-span-8 lg:order-2"
                          : "lg:col-span-8"
                    }`}
                  >
                    {/* TAB 1: LIVE ORDERS */}
                    {tab === "orders" && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {["ALL", "RECEIVED", "ACCEPTED", "PREPARING", "READY"].map((st) => {
                              const count =
                                st === "ALL"
                                  ? metrics.activeOrders.length
                                  : metrics.activeOrders.filter((o) => o.status === st).length;
                              const active = orderStatusFilter === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setOrderStatusFilter(st)}
                                  className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                                    active ? theme.activeNavCls : s.ghostBtn
                                  }`}
                                >
                                  {st} ({count})
                                </button>
                              );
                            })}
                          </div>
                          <span className={`text-[11px] font-semibold ${s.mutedText}`}>
                            {filteredActiveOrders.length} active ticket
                            {filteredActiveOrders.length === 1 ? "" : "s"}
                          </span>
                        </div>

                        {filteredActiveOrders.length === 0 ? (
                          <div
                            className={`rounded-2xl border border-dashed p-10 text-center space-y-3 ${dashedEmptyCls}`}
                          >
                            <ChefHat className={`h-9 w-9 mx-auto ${s.subtleText}`} />
                            <div className={`text-sm font-bold ${s.headingText}`}>
                              Kitchen Queue Clear
                            </div>
                            <p className={`text-xs max-w-md mx-auto ${s.mutedText}`}>
                              New customer QR orders and staff rounds appear here instantly with
                              live preparation timers.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredActiveOrders.map((order) => (
                              <div
                                key={order.id}
                                className={`${s.tile} p-4 flex flex-col justify-between gap-3`}
                              >
                                <div className="space-y-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className={`text-base font-black ${s.headingText}`}>
                                          Table {order.table?.number || "?"}
                                        </span>
                                        <span
                                          className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                                            isLight
                                              ? "bg-slate-200/80 text-slate-700"
                                              : "bg-white/10 text-slate-300"
                                          }`}
                                        >
                                          Round #{order.roundNumber}
                                        </span>
                                      </div>
                                      <div
                                        className={`mt-1 flex items-center gap-2 text-[11px] ${s.mutedText}`}
                                      >
                                        <Clock className="h-3 w-3" />
                                        <span>{formatElapsed(order.createdAt, nowMs)} ago</span>
                                        {order.estimatedPrepMinutes ? (
                                          <span>• ETA ~{order.estimatedPrepMinutes}m</span>
                                        ) : null}
                                      </div>
                                    </div>
                                    <span
                                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${orderStatusPill(
                                        order.status
                                      )}`}
                                    >
                                      {order.status}
                                    </span>
                                  </div>

                                  <div className={`space-y-1.5 border-t pt-2.5 ${s.divider}`}>
                                    {order.items.map((it) => (
                                      <div
                                        key={it.id}
                                        className="flex items-start justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0">
                                          <span
                                            className={`inline-block h-2 w-2 rounded-full mr-1.5 ${
                                              it.isVegSnapshot ? "bg-emerald-500" : "bg-rose-500"
                                            }`}
                                          />
                                          <span className={`font-semibold ${s.headingText}`}>
                                            {it.quantity}× {it.itemNameSnapshot}
                                          </span>
                                          {it.variantNameSnapshot && (
                                            <span className={`text-[11px] ml-1 ${s.mutedText}`}>
                                              ({it.variantNameSnapshot})
                                            </span>
                                          )}
                                          {it.note && (
                                            <div
                                              className={`text-[11px] pl-3.5 ${
                                                isLight ? "text-amber-700" : "text-amber-300/90"
                                              }`}
                                            >
                                              Note: {it.note}
                                            </div>
                                          )}
                                        </div>
                                        <span className={`shrink-0 font-semibold ${s.bodyText}`}>
                                          {formatINR(it.lineTotal)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>

                                  {order.notes && (
                                    <div
                                      className={`rounded-xl border px-3 py-1.5 text-[11px] ${
                                        isLight
                                          ? "border-amber-300 bg-amber-50 text-amber-900"
                                          : "border-amber-300/20 bg-amber-400/10 text-amber-100"
                                      }`}
                                    >
                                      Kitchen note: {order.notes}
                                    </div>
                                  )}
                                </div>

                                <div
                                  className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 ${s.divider}`}
                                >
                                  <span className={`text-xs font-extrabold ${s.headingText}`}>
                                    {formatINR((order.subtotal || 0) + (order.taxAmount || 0))}
                                  </span>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {order.status === "RECEIVED" && (
                                      <button
                                        type="button"
                                        onClick={() => updateOrderStatus(order.id, "ACCEPTED")}
                                        className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                                          isLight
                                            ? "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                                            : "border-cyan-300/35 bg-cyan-400/20 text-cyan-100 hover:bg-cyan-400/30"
                                        }`}
                                      >
                                        Accept
                                      </button>
                                    )}
                                    {(order.status === "RECEIVED" ||
                                      order.status === "ACCEPTED") && (
                                      <button
                                        type="button"
                                        onClick={() => updateOrderStatus(order.id, "PREPARING")}
                                        className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                                          isLight
                                            ? "border-orange-300 bg-orange-50 text-orange-900 hover:bg-orange-100"
                                            : "border-orange-300/35 bg-orange-400/20 text-orange-100 hover:bg-orange-400/30"
                                        }`}
                                      >
                                        Cooking
                                      </button>
                                    )}
                                    {order.status !== "READY" && (
                                      <button
                                        type="button"
                                        onClick={() => updateOrderStatus(order.id, "READY")}
                                        className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                                          isLight
                                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                                            : "border-emerald-300/35 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/30"
                                        }`}
                                      >
                                        Ready
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => updateOrderStatus(order.id, "SERVED")}
                                      className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold ${theme.ctaCls}`}
                                    >
                                      Served
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancelTarget(order);
                                        setCancelReason("");
                                      }}
                                      className={`rounded-xl border p-1.5 ${
                                        isLight
                                          ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                          : "border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                                      }`}
                                      title="Cancel round"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 2: TABLE FLOOR */}
                    {tab === "floor" && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {["ALL", ...areas].map((area) => {
                              const active = areaFilter === area;
                              return (
                                <button
                                  key={area}
                                  type="button"
                                  onClick={() => setAreaFilter(area)}
                                  className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                                    active ? theme.activeNavCls : s.ghostBtn
                                  }`}
                                >
                                  {area === "ALL" ? `All Areas (${data.tables.length})` : area}
                                </button>
                              );
                            })}
                          </div>
                          <span className={`text-[11px] ${s.mutedText}`}>
                            Click any table tile to inspect session
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {visibleTables.map((tbl) => {
                            const selected = selectedTable?.id === tbl.id;
                            const sess = tbl.activeSession;
                            return (
                              <button
                                key={tbl.id}
                                type="button"
                                onClick={() => setSelectedTableId(tbl.id)}
                                className={`text-left rounded-2xl border p-3.5 transition-all duration-200 ${tableGlassStyle(
                                  tbl.status
                                )} ${
                                  selected
                                    ? isLight
                                      ? "ring-2 ring-slate-900/40 scale-[1.01]"
                                      : "ring-2 ring-white/50 scale-[1.01]"
                                    : "opacity-90 hover:opacity-100"
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-black">T{tbl.number}</span>
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                      isLight ? "bg-white/75 text-slate-800" : "bg-black/30"
                                    }`}
                                  >
                                    {tbl.status.replaceAll("_", " ")}
                                  </span>
                                </div>
                                <div className="mt-1 truncate text-xs font-semibold opacity-90">
                                  {tbl.name}
                                </div>
                                <div className="mt-2 flex items-center justify-between text-[11px] opacity-85">
                                  <span className="flex items-center gap-1">
                                    <Users className="h-3 w-3" /> {tbl.capacity}
                                  </span>
                                  <span className="font-bold">
                                    {sess ? formatINR(sess.total) : tbl.area || "Main"}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* TAB 3: GUEST ALERTS */}
                    {tab === "alerts" && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Active Service Requests
                            </h3>
                            <p className={`text-xs ${s.mutedText}`}>
                              Acknowledge or resolve guest table requests in real time
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-bold ${theme.badgeCls}`}
                          >
                            {metrics.pendingAlerts.length} Pending
                          </span>
                        </div>

                        {metrics.pendingAlerts.length === 0 ? (
                          <div
                            className={`rounded-2xl border border-dashed p-10 text-center space-y-2 ${dashedEmptyCls}`}
                          >
                            <CheckCircle2 className="h-9 w-9 mx-auto text-emerald-500" />
                            <div className={`text-sm font-bold ${s.headingText}`}>
                              Zero Pending Guest Alerts
                            </div>
                            <p className={`text-xs ${s.mutedText}`}>
                              All table assistance, cutlery, and cash prompts are caught up.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {metrics.pendingAlerts.map((a) => (
                              <div
                                key={a.id}
                                className={`${s.tile} p-4 flex flex-wrap items-center justify-between gap-3`}
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className={`text-sm font-black ${s.headingText}`}>
                                      Table {a.table?.number || "?"}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                                        isLight
                                          ? "border-rose-300 bg-rose-50 text-rose-800"
                                          : "border-rose-300/35 bg-rose-500/15 text-rose-200"
                                      }`}
                                    >
                                      {a.type.replaceAll("_", " ")}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                        isLight
                                          ? "border-slate-300 bg-slate-100 text-slate-700"
                                          : "border-white/15 bg-white/10 text-slate-300"
                                      }`}
                                    >
                                      {a.status}
                                    </span>
                                  </div>
                                  <div className={`text-xs ${s.bodyText}`}>
                                    {a.reason || "Guest requested table attention"}
                                  </div>
                                  <div
                                    className={`text-[11px] flex items-center gap-1.5 ${s.mutedText}`}
                                  >
                                    <Clock className="h-3 w-3" />
                                    <span>{formatElapsed(a.createdAt, nowMs)} ago</span>
                                    <span>• {formatTime(a.createdAt)}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  {a.status === "PENDING" && (
                                    <button
                                      type="button"
                                      onClick={() => handleAlertAction(a.id, "ACKNOWLEDGED")}
                                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                                        isLight
                                          ? "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                                          : "border-cyan-300/35 bg-cyan-400/15 text-cyan-100 hover:bg-cyan-400/25"
                                      }`}
                                    >
                                      Acknowledge
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleAlertAction(a.id, "RESOLVED")}
                                    className={`rounded-xl px-3 py-1.5 text-xs font-extrabold ${theme.ctaCls}`}
                                  >
                                    Resolve
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 4: BILLING & CASH */}
                    {tab === "billing" && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Open Table Bills &amp; Settlement
                            </h3>
                            <p className={`text-xs ${s.mutedText}`}>
                              Billable dining sessions with active orders or balances
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-bold ${theme.badgeCls}`}
                          >
                            {metrics.billableOpenSessions.length} Open
                          </span>
                        </div>

                        {metrics.billableOpenSessions.length === 0 ? (
                          <div
                            className={`rounded-2xl border border-dashed p-10 text-center space-y-2 ${dashedEmptyCls}`}
                          >
                            <CreditCard className={`h-9 w-9 mx-auto ${s.subtleText}`} />
                            <div className={`text-sm font-bold ${s.headingText}`}>
                              No Open Table Bills
                            </div>
                            <p className={`text-xs ${s.mutedText}`}>
                              Active guest sessions appear here once an order is placed.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3.5">
                            {metrics.billableOpenSessions.map((sess) => {
                              const paidPayment = sess.payments.find((p) => p.status === "PAID");
                              return (
                                <div key={sess.id} className={`${s.tile} p-4 space-y-3`}>
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className={`text-base font-black ${s.headingText}`}>
                                          Table {sess.table?.number || "?"}
                                        </span>
                                        <span
                                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${theme.badgeCls}`}
                                        >
                                          {sess.status.replaceAll("_", " ")}
                                        </span>
                                        {sess.appliedOfferCode && (
                                          <span
                                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                              isLight
                                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                                : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                                            }`}
                                          >
                                            {sess.appliedOfferCode}
                                          </span>
                                        )}
                                      </div>
                                      <div
                                        className={`mt-1 flex flex-wrap items-center gap-3 text-[11px] ${s.mutedText}`}
                                      >
                                        <span>Started {formatTime(sess.startedAt)}</span>
                                        <span>{sess.orders.length} round(s)</span>
                                        {sess.customerName && (
                                          <span className={`font-medium ${s.headingText}`}>
                                            Guest: {sess.customerName}
                                          </span>
                                        )}
                                        {sess.whatsappDispatchStatus && (
                                          <span
                                            className={`inline-flex items-center gap-1 ${
                                              isLight ? "text-emerald-700" : "text-emerald-300"
                                            }`}
                                          >
                                            <MessageSquare className="h-3 w-3" />
                                            WhatsApp: {sess.whatsappDispatchStatus}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="text-right">
                                      <div className={`text-xl font-black ${s.headingText}`}>
                                        {formatINR(sess.total)}
                                      </div>
                                      <div className={`text-[10px] ${s.mutedText}`}>
                                        Sub {formatINR(sess.subtotal)} + Tax{" "}
                                        {formatINR(sess.taxAmount)}
                                        {sess.discountAmount > 0
                                          ? ` - Disc ${formatINR(sess.discountAmount)}`
                                          : ""}
                                      </div>
                                    </div>
                                  </div>

                                  <div
                                    className={`flex flex-wrap items-center gap-2 border-t pt-3 ${s.divider}`}
                                  >
                                    {sess.status !== "PAID" && (
                                      <button
                                        type="button"
                                        onClick={() => handleMarkCashPaid(sess.id)}
                                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold ${theme.ctaCls}`}
                                      >
                                        <Banknote className="h-3.5 w-3.5" />
                                        Mark Paid (Cash)
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDiscountTarget(sess);
                                        setDiscountAmt(String(sess.discountAmount || ""));
                                        setDiscountReason(sess.discountReason || "");
                                      }}
                                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${s.ghostBtn}`}
                                    >
                                      <Percent className="h-3.5 w-3.5" />
                                      Apply Discount
                                    </button>
                                    {paidPayment && (
                                      <button
                                        type="button"
                                        onClick={() => handleRefund(paidPayment.id)}
                                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                                          isLight
                                            ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                            : "border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                                        }`}
                                      >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        Mark Refunded
                                      </button>
                                    )}
                                    {sess.tableId && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetTable(sess.tableId)}
                                        className={`ml-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                                          isLight
                                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                            : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                                        }`}
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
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
                  </div>

                  {/* Right / Side Telemetry & Inspector Pane */}
                  <div
                    data-flip-id="side-live"
                    className={`${s.pane} p-5 sm:p-6 ${
                      tab === "floor"
                        ? "lg:col-span-5"
                        : tab === "alerts"
                          ? "lg:col-span-4 lg:order-1"
                          : "lg:col-span-4"
                    }`}
                  >
                    {tab === "orders" && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Kitchen Throughput
                            </h3>
                            <p className={`text-[11px] ${s.mutedText}`}>
                              8-hour order cadence &amp; live ticket mix
                            </p>
                          </div>
                          <TrendingUp className="h-4 w-4" style={{ color: theme.accentHex }} />
                        </div>

                        <SplineAreaChart
                          series={metrics.hourlyOrderSeries}
                          accentHex={theme.accentHex}
                          secondaryHex={theme.secondaryHex}
                          unitSuffix="orders"
                          mode={colorMode}
                        />

                        <div
                          className={`border-t pt-4 flex items-center justify-between gap-4 ${s.divider}`}
                        >
                          <DonutGauge
                            segments={metrics.statusMix}
                            centerValue={String(data.orders.length)}
                            centerLabel="Total"
                            size={104}
                            mode={colorMode}
                          />
                          <div className="flex-1 space-y-1.5">
                            {metrics.statusMix.map((seg) => (
                              <div
                                key={seg.label}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className={`flex items-center gap-2 ${s.bodyText}`}>
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ background: seg.color }}
                                  />
                                  {seg.label}
                                </span>
                                <span className={`font-bold ${s.headingText}`}>{seg.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {tab === "floor" && (
                      <div className="space-y-5">
                        <div
                          className={`flex items-center justify-between border-b pb-3.5 ${s.divider}`}
                        >
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Table Inspector
                            </h3>
                            <p className={`text-[11px] ${s.mutedText}`}>
                              {selectedTable
                                ? `Table ${selectedTable.number} • ${selectedTable.area || "Main Hall"}`
                                : "Select a table from the floor grid"}
                            </p>
                          </div>
                          <DonutGauge
                            segments={metrics.floorMix}
                            centerValue={`${metrics.occupancyPct}%`}
                            centerLabel="Busy"
                            size={76}
                            mode={colorMode}
                          />
                        </div>

                        {selectedTable ? (
                          <div className="space-y-4">
                            <div className={`${s.tile} p-4 space-y-2.5`}>
                              <div className="flex items-center justify-between">
                                <span className={`text-base font-black ${s.headingText}`}>
                                  Table {selectedTable.number} — {selectedTable.name}
                                </span>
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${theme.badgeCls}`}
                                >
                                  {selectedTable.status.replaceAll("_", " ")}
                                </span>
                              </div>
                              <div className={`grid grid-cols-2 gap-2 text-xs pt-1 ${s.bodyText}`}>
                                <div>Seats: {selectedTable.capacity}</div>
                                <div>Area: {selectedTable.area || "Main Hall"}</div>
                              </div>

                              {selectedTable.activeSession ? (
                                <div
                                  className={`mt-2 border-t pt-2.5 space-y-1.5 text-xs ${s.divider}`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className={s.mutedText}>Running Check</span>
                                    <span className={`font-black ${s.headingText}`}>
                                      {formatINR(selectedTable.activeSession.total)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className={s.mutedText}>Orders Placed</span>
                                    <span className={`font-semibold ${s.bodyText}`}>
                                      {selectedTable.activeSession.orders.length} round(s)
                                    </span>
                                  </div>
                                  {selectedTable.activeSession.customerName && (
                                    <div className="flex items-center justify-between">
                                      <span className={s.mutedText}>Guest</span>
                                      <span
                                        className={`font-semibold ${
                                          isLight ? "text-emerald-700" : "text-emerald-200"
                                        }`}
                                      >
                                        {selectedTable.activeSession.customerName}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className={`pt-2 text-xs ${s.mutedText}`}>
                                  No active billable session on this table.
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setStaffOrderOpen(true)}
                                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold ${theme.ctaCls}`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Place Staff Order
                              </button>
                              {canBill && selectedTable.activeSession && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMarkCashPaid(selectedTable.activeSession!.id)
                                  }
                                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                                    isLight
                                      ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                      : "border-amber-300/35 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25"
                                  }`}
                                >
                                  Mark Cash Paid
                                </button>
                              )}
                              {selectedTable.status !== "FREE" && (
                                <button
                                  type="button"
                                  onClick={() => handleResetTable(selectedTable.id)}
                                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                                    isLight
                                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                                      : "border-emerald-400/35 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25"
                                  }`}
                                >
                                  Free Table
                                </button>
                              )}
                              {selectedTable.menuUrl && (
                                <a
                                  href={selectedTable.menuUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${s.ghostBtn}`}
                                >
                                  <QrCode className="h-3.5 w-3.5" />
                                  QR Menu
                                </a>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    )}

                    {tab === "alerts" && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Alert Telemetry
                            </h3>
                            <p className={`text-[11px] ${s.mutedText}`}>
                              Distribution of live requests
                            </p>
                          </div>
                          <Bell className="h-4 w-4 text-rose-500" />
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <DonutGauge
                            segments={metrics.alertMix}
                            centerValue={String(metrics.pendingAlerts.length)}
                            centerLabel="Open"
                            size={104}
                            mode={colorMode}
                          />
                          <div className="flex-1 space-y-1.5">
                            {metrics.alertMix.map((seg) => (
                              <div
                                key={seg.label}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className={`flex items-center gap-2 ${s.bodyText}`}>
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ background: seg.color }}
                                  />
                                  {seg.label}
                                </span>
                                <span className={`font-bold ${s.headingText}`}>{seg.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className={`border-t pt-4 ${s.divider}`}>
                          <div
                            className={`text-[11px] font-bold uppercase tracking-wider mb-2 ${s.mutedText}`}
                          >
                            Recently Resolved
                          </div>
                          <div
                            className={`space-y-2 max-h-48 overflow-y-auto pr-1 ${s.scrollCls}`}
                          >
                            {metrics.resolvedAlerts.slice(0, 5).map((a) => (
                              <div
                                key={a.id}
                                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${subtleCardBg}`}
                              >
                                <span className={`font-semibold ${s.headingText}`}>
                                  T{a.table?.number || "?"} • {a.type.replaceAll("_", " ")}
                                </span>
                                <span
                                  className={`text-[10px] font-bold ${
                                    isLight ? "text-emerald-700" : "text-emerald-300"
                                  }`}
                                >
                                  RESOLVED
                                </span>
                              </div>
                            ))}
                            {metrics.resolvedAlerts.length === 0 && (
                              <div className={`text-xs ${s.subtleText}`}>
                                No resolved alerts yet this shift.
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {tab === "billing" && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                              Settlement Breakdown
                            </h3>
                            <p className={`text-[11px] ${s.mutedText}`}>
                              Live session statuses &amp; check distribution
                            </p>
                          </div>
                          <Banknote className="h-4 w-4 text-emerald-500" />
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <DonutGauge
                            segments={metrics.billMix}
                            centerValue={String(metrics.billableOpenSessions.length)}
                            centerLabel="Bills"
                            size={104}
                            mode={colorMode}
                          />
                          <div className="flex-1 space-y-1.5">
                            {metrics.billMix.map((seg) => (
                              <div
                                key={seg.label}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className={`flex items-center gap-2 ${s.bodyText}`}>
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ background: seg.color }}
                                  />
                                  {seg.label}
                                </span>
                                <span className={`font-bold ${s.headingText}`}>{seg.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className={`border-t pt-4 ${s.divider}`}>
                          <SplineAreaChart
                            series={
                              metrics.billableOpenSessions.length > 0
                                ? metrics.billableOpenSessions.slice(0, 8).map((sess) => ({
                                    label: `T${sess.table?.number || "?"}`,
                                    value: Math.round(sess.total || 0),
                                  }))
                                : metrics.hourlyOrderSeries
                            }
                            accentHex={theme.accentHex}
                            secondaryHex={theme.secondaryHex}
                            unitSuffix={
                              metrics.billableOpenSessions.length > 0 ? "INR" : "orders"
                            }
                            mode={colorMode}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: 3 Morphing Bottom Summary Panes (bottom-1 .. bottom-3) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {/* bottom-1: Recent Served / Cancelled Orders */}
                  <div data-flip-id="bottom-1" className={`${s.pane} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-extrabold uppercase tracking-[0.14em] ${s.mutedText}`}
                      >
                        Recent Completed Rounds
                      </span>
                      <Activity className={`h-4 w-4 ${s.subtleText}`} />
                    </div>
                    <div className="space-y-2">
                      {metrics.completedOrders.slice(0, 4).map((o) => (
                        <div
                          key={o.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${subtleCardBg}`}
                        >
                          <div className="min-w-0">
                            <span className={`font-bold ${s.headingText}`}>
                              T{o.table?.number || "?"} • #{o.roundNumber}
                            </span>
                            <span className={`ml-2 ${s.mutedText}`}>
                              {o.items.length} item(s)
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${orderStatusPill(
                              o.status
                            )}`}
                          >
                            {o.status}
                          </span>
                        </div>
                      ))}
                      {metrics.completedOrders.length === 0 && (
                        <div className={`text-xs py-3 ${s.subtleText}`}>
                          Served and cancelled orders appear here.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* bottom-2: Live Pending Alerts / Floor Snapshot */}
                  <div data-flip-id="bottom-2" className={`${s.pane} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-extrabold uppercase tracking-[0.14em] ${s.mutedText}`}
                      >
                        Quick Floor Pulse
                      </span>
                      <button
                        type="button"
                        onClick={() => switchTab(tab === "alerts" ? "floor" : "alerts")}
                        className="text-[11px] font-bold hover:underline"
                        style={{ color: theme.accentHex }}
                      >
                        {tab === "alerts" ? "Open Floor →" : "All Alerts →"}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {metrics.pendingAlerts.slice(0, 3).map((a) => (
                        <div
                          key={a.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                            isLight
                              ? "border-rose-200 bg-rose-50 text-rose-900"
                              : "border-rose-400/25 bg-rose-500/10 text-rose-100"
                          }`}
                        >
                          <span className="font-bold">
                            Table {a.table?.number || "?"} — {a.type.replaceAll("_", " ")}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAlertAction(a.id, "RESOLVED")}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                              isLight
                                ? "bg-rose-600 text-white hover:bg-rose-700"
                                : "bg-white/15 text-white hover:bg-white/25"
                            }`}
                          >
                            Resolve
                          </button>
                        </div>
                      ))}
                      {metrics.pendingAlerts.length === 0 && (
                        <div
                          className={`rounded-xl border px-3 py-3 text-xs ${
                            isLight
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                              : "border-emerald-400/20 bg-emerald-500/[0.08] text-emerald-100"
                          }`}
                        >
                          {metrics.freeTables.length} free tables • {metrics.occupiedTables.length}{" "}
                          busy • No urgent waiter alerts
                        </div>
                      )}
                    </div>
                  </div>

                  {/* bottom-3: Restaurant Posture & Studio Shortcuts */}
                  <div data-flip-id="bottom-3" className={`${s.pane} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-extrabold uppercase tracking-[0.14em] ${s.mutedText}`}
                      >
                        Venue Security &amp; Studio
                      </span>
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className={`rounded-xl border p-2.5 ${subtleCardBg}`}>
                        <div className={`text-[10px] ${s.mutedText}`}>GPS Guard</div>
                        <div className={`font-bold mt-0.5 ${s.headingText}`}>
                          {data.restaurant.gpsGuardEnabled ? "Active" : "Off"}
                        </div>
                      </div>
                      <div className={`rounded-xl border p-2.5 ${subtleCardBg}`}>
                        <div className={`text-[10px] ${s.mutedText}`}>KDS Lock</div>
                        <div className={`font-bold mt-0.5 ${s.headingText}`}>
                          {data.restaurant.kdsLockEnabled ? "PIN Active" : "Open"}
                        </div>
                      </div>
                    </div>
                    {isOwnerOrManager && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => switchTab("menu")}
                          className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${s.ghostBtn}`}
                        >
                          Menu Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => switchTab("tables")}
                          className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${s.ghostBtn}`}
                        >
                          Tables &amp; QR
                        </button>
                        <button
                          type="button"
                          onClick={() => switchTab("gps")}
                          className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${s.ghostBtn}`}
                        >
                          GPS Guard
                        </button>
                        <button
                          type="button"
                          onClick={() => switchTab("kds_lock")}
                          className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${s.ghostBtn}`}
                        >
                          KDS Lock
                        </button>
                        {canReports && (
                          <button
                            type="button"
                            onClick={() => switchTab("customers")}
                            className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${s.ghostBtn}`}
                          >
                            Customers
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Studio & Management Sub-Views */}
            {tab === "menu" && isOwnerOrManager && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <MenuManagerTab
                  token={token}
                  categories={data.categories}
                  menuItems={data.menuItems}
                  onReload={() => loadBootstrap(token)}
                  mode={colorMode}
                  theme={theme}
                />
              </div>
            )}

            {tab === "tables" && isOwnerOrManager && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <TablesQrTab
                  token={token}
                  restaurant={data.restaurant}
                  tables={data.tables}
                  onReload={() => loadBootstrap(token)}
                  mode={colorMode}
                  theme={theme}
                />
              </div>
            )}

            {tab === "gps" && isOwnerOrManager && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <GpsGuardTab
                  token={token}
                  restaurant={data.restaurant}
                  onReload={() => loadBootstrap(token)}
                  mode={colorMode}
                  theme={theme}
                />
              </div>
            )}

            {tab === "kds_lock" && isOwnerOrManager && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <KdsSecurityTab
                  token={token}
                  restaurant={data.restaurant}
                  onReload={() => loadBootstrap(token)}
                  mode={colorMode}
                  theme={theme}
                />
              </div>
            )}

            {tab === "scratch_cards" && isOwnerOrManager && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <ScratchCardsTab
                  token={token}
                  menuItems={data.menuItems}
                  mode={colorMode}
                  theme={theme}
                />
              </div>
            )}

            {tab === "customers" && canReports && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <CustomersTab token={token} mode={colorMode} theme={theme} />
              </div>
            )}

            {tab === "reports" && canReports && (
              <div className={`${s.pane} p-5 sm:p-6`}>
                <ReportsTab token={token} mode={colorMode} theme={theme} />
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Cmd+K Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 backdrop-blur-md p-4 pt-20"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className={`w-full max-w-lg overflow-hidden ${s.popover}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center gap-3 border-b px-4 py-3.5 ${s.divider}`}>
              <Search className={`h-4 w-4 ${s.mutedText}`} />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to workspace, action, or theme…"
                className={`w-full bg-transparent text-sm focus:outline-none ${s.headingText} ${
                  isLight ? "placeholder-slate-400" : "placeholder-slate-500"
                }`}
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                  isLight
                    ? "border-slate-300 text-slate-500"
                    : "border-white/15 text-slate-400"
                }`}
              >
                ESC
              </button>
            </div>
            <div className={`max-h-80 overflow-y-auto p-2 space-y-1 ${s.scrollCls}`}>
              {filteredCmdTabs.map((n) => {
                const Icon = n.icon;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      switchTab(n.id);
                      setCmdOpen(false);
                      setCmdQuery("");
                    }}
                    className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition ${
                      isLight
                        ? "text-slate-800 hover:bg-slate-100"
                        : "text-slate-200 hover:bg-white/[0.08]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      <span>Switch to {n.label}</span>
                    </span>
                    <ArrowUpRight className={`h-3.5 w-3.5 ${s.subtleText}`} />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  toggleColorMode();
                  setCmdOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition ${
                  isLight
                    ? "text-indigo-700 hover:bg-slate-100"
                    : "text-amber-200 hover:bg-white/[0.08]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                  <span>Switch to {isLight ? "Dark Mode" : "Light Mode"}</span>
                </span>
                <span className={`text-[10px] ${s.mutedText}`}>Appearance</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCmdOpen(false);
                  setStaffOrderOpen(true);
                }}
                className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition ${
                  isLight
                    ? "text-sky-700 hover:bg-slate-100"
                    : "text-cyan-200 hover:bg-white/[0.08]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Plus className="h-4 w-4" />
                  <span>Create Order for Table</span>
                </span>
                <span className={`text-[10px] ${s.mutedText}`}>Modal</span>
              </button>
              <Link
                href="/kds"
                className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition ${
                  isLight
                    ? "text-slate-800 hover:bg-slate-100"
                    : "text-slate-200 hover:bg-white/[0.08]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <ChefHat className="h-4 w-4" />
                  <span>Open Kitchen Display (/kds)</span>
                </span>
                <ArrowUpRight className={`h-3.5 w-3.5 ${s.subtleText}`} />
              </Link>
              {user.role === "OWNER" && (
                <Link
                  href="/owner"
                  className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition ${
                    isLight
                      ? "text-amber-700 hover:bg-slate-100"
                      : "text-amber-200 hover:bg-white/[0.08]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Crown className="h-4 w-4" />
                    <span>Open Owner Executive Suite (/owner)</span>
                  </span>
                  <ArrowUpRight className={`h-3.5 w-3.5 ${s.subtleText}`} />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
          onClick={() => setCancelTarget(null)}
        >
          <div
            className={`${s.modal} w-full max-w-md p-6 space-y-4`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div
                className={`flex items-center gap-2 ${
                  isLight ? "text-rose-700" : "text-rose-200"
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-sm font-extrabold">
                  Cancel Table {cancelTarget.table?.number || "?"} Round #{cancelTarget.roundNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className={`rounded-lg p-1 ${s.mutedText}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (e.g., Guest changed mind)"
              className={s.input}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold ${s.ghostBtn}`}
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = cancelTarget;
                  setCancelTarget(null);
                  await updateOrderStatus(target.id, "CANCELLED", cancelReason);
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-500"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Apply Discount Modal */}
      {discountTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
          onClick={() => setDiscountTarget(null)}
        >
          <form
            onSubmit={handleApplyDiscount}
            className={`${s.modal} w-full max-w-md p-6 space-y-4`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                Apply Discount — Table {discountTarget.table?.number || "?"}
              </h3>
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className={`rounded-lg p-1 ${s.mutedText}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label
                  className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                >
                  Discount Amount (INR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={discountAmt}
                  onChange={(e) => setDiscountAmt(e.target.value)}
                  className={s.input}
                />
              </div>
              <div>
                <label
                  className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                >
                  Reason
                </label>
                <input
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Complimentary / Manager courtesy"
                  className={s.input}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold ${s.ghostBtn}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-xl px-4 py-2 text-xs font-extrabold ${theme.ctaCls}`}
              >
                Save Discount
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Order Modal */}
      <StaffOrderModal
        open={staffOrderOpen}
        onClose={() => setStaffOrderOpen(false)}
        token={token}
        tables={data.tables}
        menuItems={data.menuItems}
        onCreated={() => loadBootstrap(token)}
        mode={colorMode}
        theme={theme}
      />

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 text-xs font-bold ${s.popover}`}>
          {toast}
        </div>
      )}
    </div>
  );
}
