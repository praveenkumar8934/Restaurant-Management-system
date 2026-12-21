"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import { createAuthClient } from "@neon/auth";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import {
  Activity,
  ArrowUpRight,
  Banknote,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Command,
  Crown,
  Download,
  Grid2X2,
  Layers,
  LayoutDashboard,
  LogOut,
  Moon,
  Palette,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { API_URL, apiFetch, SOCKET_URL } from "@/lib/api";
import { formatElapsed, formatINR, formatTime } from "@/lib/format";
import { playAlertChime } from "@/lib/sound";
import {
  MenuCategory,
  MenuItem,
  Order,
  Payment,
  RestaurantInfo,
  ServiceRequest,
  StaffUser,
  TableInfo,
  TableSession,
} from "@/lib/types";
import { StaffSettingsTab } from "@/components/manager/StaffSettingsTab";
import { CustomersTab } from "@/components/manager/CustomersTab";
import { OwnerAuthGate } from "@/components/owner/OwnerAuthGate";
import {
  AnimatedMetric,
  ColorMode,
  DonutGauge,
  GlassSparkline,
  OWNER_THEMES,
  OwnerThemeId,
  SplineAreaChart,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

if (typeof window !== "undefined") {
  gsap.registerPlugin(Flip);
}

type OwnerTab = "overview" | "finance" | "team" | "dishes" | "customers" | "settings";

interface BootstrapData {
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  orders: Order[];
  alerts: ServiceRequest[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeSessions: TableSession[];
}

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  assignedArea: string;
  isActive: boolean;
  createdAt?: string;
}

interface RecentPaymentRow extends Payment {
  session?: TableSession;
}

interface ReportsOverviewData {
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
  hourlyDistribution: Array<{ hour: number; orders: number }>;
  recentPayments: RecentPaymentRow[];
  activityLogs: Array<{
    id: string;
    userName: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
}

function OwnerDashboardInner() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [reports, setReports] = useState<ReportsOverviewData | null>(null);
  const [staffList, setStaffList] = useState<StaffRow[]>([]);
  const [reportDays, setReportDays] = useState<1 | 7 | 30>(7);

  const [tab, setTab] = useState<OwnerTab>("overview");
  const [themeId, setThemeId] = useState<OwnerThemeId>("nebula");
  const [colorMode, setColorMode] = useState<ColorMode>("dark");
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState<"orders" | "cumulative">("orders");

  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");

  const [discountTarget, setDiscountTarget] = useState<TableSession | null>(null);
  const [discountAmt, setDiscountAmt] = useState("50");
  const [discountReason, setDiscountReason] = useState("Owner courtesy discount");
  const [toast, setToast] = useState("");

  // Team creation state
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [newStaffRole, setNewStaffRole] = useState("MANAGER");
  const [newStaffArea, setNewStaffArea] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [loadError, setLoadError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);

  const flipStateRef = useRef<Flip.FlipState | null>(null);

  useEffect(() => {
    try {
      const savedTheme =
        (window.localStorage.getItem("owner_glass_theme") as OwnerThemeId | null) ||
        (window.localStorage.getItem("naveen_manager_theme") as OwnerThemeId | null);
      if (savedTheme && OWNER_THEMES[savedTheme]) setThemeId(savedTheme);
      const savedMode = window.localStorage.getItem("naveen_ui_mode") as ColorMode | null;
      if (savedMode === "light" || savedMode === "dark") setColorMode(savedMode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSelectTheme = (id: OwnerThemeId) => {
    setThemeId(id);
    setThemePickerOpen(false);
    try {
      window.localStorage.setItem("owner_glass_theme", id);
      window.localStorage.setItem("naveen_owner_theme", id);
    } catch {
      // ignore
    }
  };

  const toggleColorMode = () => {
    const next: ColorMode = colorMode === "dark" ? "light" : "dark";
    setColorMode(next);
    try {
      window.localStorage.setItem("naveen_ui_mode", next);
    } catch {
      // ignore
    }
  };

  const switchTab = useCallback(
    (nextTab: OwnerTab) => {
      if (nextTab === tab) return;
      const isFlip = (t: OwnerTab) => t !== "settings" && t !== "customers";
      if (
        typeof window !== "undefined" &&
        isFlip(tab) &&
        isFlip(nextTab) &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        flipStateRef.current = Flip.getState("[data-flip-id]");
      } else {
        flipStateRef.current = null;
      }
      setTab(nextTab);
    },
    [tab]
  );

  useLayoutEffect(() => {
    const state = flipStateRef.current;
    if (!state) return;
    flipStateRef.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    Flip.from(state, {
      duration: 0.18,
      ease: "power2.out",
      scale: true,
      prune: true,
      onComplete: () => {
        gsap.set("[data-flip-id]", { clearProps: "transform" });
      },
    });
  }, [tab]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const loadAllOwnerData = useCallback(async (authToken: string, days: number) => {
    const [bootRes, repRes, staffRes] = await Promise.all([
      apiFetch<BootstrapData>("/api/manager/bootstrap", { token: authToken }),
      apiFetch<ReportsOverviewData>(`/api/manager/reports?days=${days}`, {
        token: authToken,
      }).catch(() => null),
      apiFetch<{ staff: StaffRow[] }>("/api/manager/staff", {
        token: authToken,
      }).catch(() => ({ staff: [] })),
    ]);
    setData(bootRes);
    if (repRes) setReports(repRes);
    setStaffList(staffRes.staff);
    setLoadError("");
  }, []);

  useEffect(() => {
    const t = localStorage.getItem("naveen_staff_token");
    const uRaw = localStorage.getItem("naveen_staff_user");
    if (!t || !uRaw) {
      setAuthRequired(true);
      return;
    }

    let parsedUser: StaffUser;
    try {
      parsedUser = JSON.parse(uRaw) as StaffUser;
    } catch {
      localStorage.removeItem("naveen_staff_token");
      localStorage.removeItem("naveen_staff_user");
      setAuthRequired(true);
      return;
    }

    if (parsedUser.role !== "OWNER") {
      router.push(parsedUser.role === "KITCHEN" ? "/kds" : "/manager");
      return;
    }

    setAuthRequired(false);
    setToken(t);
    setUser(parsedUser);
    loadAllOwnerData(t, reportDays).catch((err: unknown) => {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem("naveen_staff_token");
        localStorage.removeItem("naveen_staff_user");
        setToken("");
        setUser(null);
        setAuthRequired(true);
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the backend API. Click Retry below."
        );
      }
    });
  }, [router, loadAllOwnerData, reportDays]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
        setThemePickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        loadAllOwnerData(token, reportDays).catch(() => {});
      }, 220);
    };

    socket.on("order:new", (order: Order) => {
      if (soundEnabled) playAlertChime("order");
      showToast(`New order received • Table ${order.table?.number || ""}`);
      scheduleRefresh();
    });
    socket.on("order:updated", scheduleRefresh);
    socket.on("alert:new", (alert: ServiceRequest) => {
      if (soundEnabled) playAlertChime("waiter");
      showToast(`${alert.type.replace(/_/g, " ")} • Table ${alert.table?.number || ""}`);
      scheduleRefresh();
    });
    socket.on("alert:updated", scheduleRefresh);
    socket.on("table:updated", scheduleRefresh);
    socket.on("staff:updated", (payload?: { type?: string; name?: string }) => {
      if (payload?.type === "SIGNUP_PENDING") {
        if (soundEnabled) playAlertChime("waiter");
        showToast(`New Google Manager request: ${payload.name || "Staff"}`);
      }
      scheduleRefresh();
    });

    const poll = setInterval(() => {
      loadAllOwnerData(token, reportDays).catch(() => {});
    }, 15000);

    return () => {
      clearInterval(poll);
      if (refreshTimer) window.clearTimeout(refreshTimer);
      socket.disconnect();
    };
  }, [token, user, soundEnabled, reportDays, loadAllOwnerData, showToast]);

  const handleLogout = async () => {
    localStorage.removeItem("naveen_staff_token");
    localStorage.removeItem("naveen_staff_user");
    const neonUrl = process.env.NEXT_PUBLIC_NEON_AUTH_URL;
    if (neonUrl) {
      try {
        await createAuthClient(neonUrl).signOut();
      } catch {
        // ignore
      }
    }
    setToken("");
    setUser(null);
    setData(null);
    setAuthRequired(true);
  };

  const handleAlertAction = async (alertId: string, status: "ACKNOWLEDGED" | "RESOLVED") => {
    setData((prev) =>
      prev
        ? { ...prev, alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, status } : a)) }
        : prev
    );
    showToast(`Alert ${status.toLowerCase()}`);
    await apiFetch(`/api/manager/alerts/${alertId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
    loadAllOwnerData(token, reportDays).catch(() => {});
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
    showToast("Session marked PAID (Cash)");
    await apiFetch(`/api/manager/sessions/${sessionId}/mark-cash-paid`, {
      method: "POST",
      token,
    });
    loadAllOwnerData(token, reportDays).catch(() => {});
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
    await loadAllOwnerData(token, reportDays);
    showToast("Courtesy discount applied");
  };

  const handleToggleStaffActive = async (member: StaffRow) => {
    try {
      await apiFetch(`/api/manager/staff/${member.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ isActive: !member.isActive }),
      });
      await loadAllOwnerData(token, reportDays);
      showToast(
        member.isActive
          ? `Disabled access for ${member.name}`
          : `Accepted & activated ${member.name}`
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Could not update staff status");
    }
  };

  const handleRejectOrRemoveStaff = async (member: StaffRow, isReject: boolean) => {
    try {
      await apiFetch(`/api/manager/staff/${member.id}`, {
        method: "DELETE",
        token,
      });
      await loadAllOwnerData(token, reportDays);
      showToast(
        isReject
          ? `Rejected request from ${member.name}`
          : `Removed ${member.name} from staff`
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Could not remove staff user");
    }
  };

  const handleChangeStaffRole = async (memberId: string, role: string) => {
    try {
      await apiFetch(`/api/manager/staff/${memberId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ role }),
      });
      await loadAllOwnerData(token, reportDays);
      showToast(`Role updated to ${role}`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Could not change role");
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/manager/staff", {
      method: "POST",
      token,
      body: JSON.stringify({
        name: newStaffName,
        email: newStaffEmail,
        password: newStaffPassword,
        role: newStaffRole,
        assignedArea: newStaffArea,
      }),
    });
    setNewStaffName("");
    setNewStaffEmail("");
    setNewStaffPassword("");
    await loadAllOwnerData(token, reportDays);
    showToast(`Staff account created (${newStaffRole})`);
  };

  const exportCsv = async () => {
    const res = await fetch(`${API_URL}/api/manager/reports/export.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "owner-settlement-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Settlement CSV downloaded");
  };

  const pendingStaff = useMemo(() => staffList.filter((st) => !st.isActive), [staffList]);
  const activeStaff = useMemo(() => staffList.filter((st) => st.isActive), [staffList]);
  const theme = getGlassTheme(themeId, colorMode);
  const s = getGlassSurfaces(colorMode);
  const isLight = colorMode === "light";
  const activePaneCls = s.pane;

  if (authRequired) {
    return (
      <OwnerAuthGate
        onAuthenticated={(newToken, newUser) => {
          setAuthRequired(false);
          setLoadError("");
          setToken(newToken);
          setUser(newUser);
          loadAllOwnerData(newToken, reportDays).catch((err: unknown) => {
            setLoadError(
              err instanceof Error
                ? err.message
                : "Unable to load Owner telemetry. Click Retry below."
            );
          });
        }}
      />
    );
  }

  if (!data || !user) {
    return (
      <div
        style={{ backgroundColor: theme.canvasBg }}
        className={`min-h-screen flex flex-col items-center justify-center p-6 ${s.rootText}`}
      >
        {loadError ? (
          <div className={`${activePaneCls} max-w-md w-full p-7 text-center space-y-4`}>
            <WifiOff className="h-8 w-8 text-amber-500 mx-auto" />
            <h2 className={`text-base font-bold ${s.headingText}`}>Connection Interrupted</h2>
            <p className={`text-xs leading-relaxed ${s.mutedText}`}>{loadError}</p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  if (token) loadAllOwnerData(token, reportDays).catch((e) => setLoadError(String(e)));
                }}
                className={`rounded-xl px-4 py-2.5 text-xs font-bold ${theme.ctaCls}`}
              >
                Retry Connection
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.1]"
              >
                Sign In Again
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Sparkles className="h-6 w-6 animate-pulse text-indigo-300" />
            <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">
              Loading Owner Executive Suite…
            </p>
          </div>
        )}
      </div>
    );
  }

  const activeOrders = data.orders.filter((o) =>
    ["RECEIVED", "ACCEPTED", "PREPARING", "READY"].includes(o.status)
  );
  const pendingAlerts = data.alerts.filter((a) => a.status !== "RESOLVED");
  const occupiedTables = data.tables.filter((t) => t.status !== "FREE");
  const occupancyPct =
    data.tables.length > 0 ? Math.round((occupiedTables.length / data.tables.length) * 100) : 0;

  const summary = reports?.summary;
  const totalRev = summary?.totalRevenue || 0;
  const onlinePct = totalRev > 0 ? Math.round(((summary?.onlineTotal || 0) / totalRev) * 100) : 0;
  const cashPct = totalRev > 0 ? 100 - onlinePct : 0;

  const hourly =
    reports?.hourlyDistribution || Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  const hourlyCounts = hourly.map((h) => h.orders);
  const cumulativeSeries = hourly.reduce<Array<{ label: string; value: number }>>((acc, h) => {
    const prev = acc.length > 0 ? acc[acc.length - 1].value : 0;
    acc.push({ label: `${String(h.hour).padStart(2, "0")}:00`, value: prev + h.orders });
    return acc;
  }, []);
  const hourlySeries = hourly.map((h) => ({
    label: `${String(h.hour).padStart(2, "0")}:00`,
    value: h.orders,
  }));

  const overviewNav: Array<{
    id: OwnerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "overview", label: "Home", icon: Crown, badge: pendingStaff.length || undefined },
    { id: "team", label: "Team", icon: Users },
    { id: "finance", label: "Finance", icon: Wallet },
    { id: "dishes", label: "Dishes", icon: UtensilsCrossed },
  ];

  const filteredStaff = activeStaff.filter(
    (s) => roleFilter === "ALL" || s.role === roleFilter
  );

  const roleCounts = ["OWNER", "MANAGER", "CASHIER", "WAITER", "KITCHEN"].map((role, idx) => ({
    label: role,
    value: activeStaff.filter((s) => s.role === role).length,
    color: ["#818CF8", "#22D3EE", "#34D399", "#FBBF24", "#FB7185"][idx],
  }));

  const topShowcaseItems =
    data.menuItems.slice(0, 4).length > 0 ? data.menuItems.slice(0, 4) : [];

  const availableDishesCount = data.menuItems.filter((m) => m.isAvailable).length;

  const commandActions = [
    ...overviewNav.map((item) => ({
      id: `nav-${item.id}`,
      label: `Open ${item.label}`,
      hint: "Morph glass grid",
      action: () => {
        switchTab(item.id);
        setCommandOpen(false);
      },
    })),
    {
      id: "nav-customers",
      label: "Open Registered Customers",
      hint: "Guest CRM & order history",
      action: () => {
        switchTab("customers");
        setCommandOpen(false);
      },
    },
    {
      id: "nav-settings",
      label: "Open Brand & Tax Settings",
      hint: "Restaurant configuration",
      action: () => {
        switchTab("settings");
        setCommandOpen(false);
      },
    },
    ...(Object.keys(OWNER_THEMES) as OwnerThemeId[]).map((tid) => ({
      id: `theme-${tid}`,
      label: `Switch Theme: ${getGlassTheme(tid, colorMode).name}`,
      hint: "Ambient glass palette",
      action: () => {
        handleSelectTheme(tid);
        setCommandOpen(false);
      },
    })),
    {
      id: "action-mode",
      label: `Switch to ${isLight ? "Dark Mode" : "Light Mode"}`,
      hint: "Appearance",
      action: () => {
        toggleColorMode();
        setCommandOpen(false);
      },
    },
    {
      id: "action-csv",
      label: "Export GST Settlement CSV",
      hint: "Download report",
      action: () => {
        exportCsv();
        setCommandOpen(false);
      },
    },
    {
      id: "action-manager",
      label: "Floor Manager Console",
      hint: "Open /manager",
      action: () => router.push("/manager"),
    },
    {
      id: "action-kds",
      label: "Kitchen Display (KDS)",
      hint: "Open /kds",
      action: () => router.push("/kds"),
    },
  ].filter(
    (a) =>
      !commandQuery.trim() ||
      a.label.toLowerCase().includes(commandQuery.toLowerCase()) ||
      a.hint.toLowerCase().includes(commandQuery.toLowerCase())
  );

  const headerMeta: Record<OwnerTab, { title: string; subtitle: string }> = {
    overview: {
      title: `Good service, ${user.name.split(" ")[0]}`,
      subtitle: `${pendingStaff.length + pendingAlerts.length} action item(s) • ${
        data.restaurant.name
      } live`,
    },
    team: {
      title: "Team & Governance",
      subtitle: `Who runs ${data.restaurant.name}, role clearances & audit log`,
    },
    finance: {
      title: "Finance & GST",
      subtitle: "Gross revenue, channel split, settlements and tax totals",
    },
    dishes: {
      title: "Dishes & Menu",
      subtitle: `${data.menuItems.length} published dish(es) • stock, prep ETA & guest ratings`,
    },
    customers: {
      title: "Registered Customers & Order History",
      subtitle: "Track dine-in guest profiles, mobile/WhatsApp contacts, visits & complete dish history",
    },
    settings: {
      title: "Brand & Tax",
      subtitle: "Restaurant identity, GST %, PIN lock & session rules",
    },
  };

  return (
    <div
      style={{ backgroundColor: theme.canvasBg }}
      className={`relative min-h-screen overflow-x-hidden flex transition-colors duration-700 ${s.rootText}`}
    >
      {/* Dynamic 5-Theme Ambient Mesh Blobs Behind Glass Panes */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`animate-aurora absolute -top-36 right-1/6 h-[560px] w-[560px] rounded-full ${theme.blob1} blur-[150px] transition-colors duration-700`}
        />
        <div
          className={`animate-aurora absolute top-1/3 left-[-80px] h-[500px] w-[500px] rounded-full ${theme.blob2} blur-[155px] transition-colors duration-700`}
          style={{ animationDelay: "-5s" }}
        />
        <div
          className={`animate-aurora absolute -bottom-44 right-1/4 h-[520px] w-[520px] rounded-full ${theme.blob3} blur-[155px] transition-colors duration-700`}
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

      {/* Left Frosted Glass Sidebar (Desktop) */}
      <aside className={`relative z-20 hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto w-60 shrink-0 flex-col justify-between p-4 ${s.sidebar}`}>
        <div className="space-y-5">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${theme.accentGradient} text-white shadow-lg`}
              >
                <Crown className="h-4 w-4" />
              </div>
              <span className={`truncate text-sm font-extrabold tracking-tight ${s.headingText}`}>
                {data.restaurant.name}
              </span>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${theme.badgeCls}`}
            >
              Owner
            </span>
          </div>

          {/* Search Command Bar */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs ${s.ghostBtn}`}
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              <span>Search…</span>
            </span>
            <kbd
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                isLight
                  ? "border-slate-300 bg-slate-100 text-slate-600"
                  : "border-white/15 bg-black/35 text-slate-300"
              }`}
            >
              ⌘ K
            </kbd>
          </button>

          {/* OVERVIEW Nav */}
          <div className="space-y-1">
            <div
              className={`px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] ${s.subtleText}`}
            >
              Overview
            </div>
            {overviewNav.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all duration-200 ${
                    active
                      ? theme.activeNavCls
                      : `border-transparent ${s.mutedText} ${
                          isLight
                            ? "hover:bg-slate-200/60 hover:text-slate-950"
                            : "hover:bg-white/[0.05] hover:text-white"
                        }`
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* WORKSPACE Nav */}
          <div className="space-y-1">
            <div
              className={`px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] ${s.subtleText}`}
            >
              Workspace
            </div>
            <Link
              href="/manager"
              className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                isLight
                  ? "text-slate-600 hover:bg-slate-200/60 hover:text-slate-950"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutDashboard className="h-4 w-4" />
                <span>Floor Console</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </Link>
            <Link
              href="/kds"
              className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                isLight
                  ? "text-slate-600 hover:bg-slate-200/60 hover:text-slate-950"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ChefHat className="h-4 w-4" />
                <span>Kitchen Display</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </Link>
            <button
              type="button"
              onClick={() => switchTab("customers")}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                tab === "customers"
                  ? theme.activeNavCls
                  : `border-transparent ${s.mutedText} ${
                      isLight
                        ? "hover:bg-slate-200/60 hover:text-slate-950"
                        : "hover:bg-white/[0.05] hover:text-white"
                    }`
              }`}
            >
              <span className="flex items-center gap-2.5">
                <UserCheck className="h-4 w-4" />
                <span>Customers</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => switchTab("settings")}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                tab === "settings"
                  ? theme.activeNavCls
                  : `border-transparent ${s.mutedText} ${
                      isLight
                        ? "hover:bg-slate-200/60 hover:text-slate-950"
                        : "hover:bg-white/[0.05] hover:text-white"
                    }`
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Settings className="h-4 w-4" />
                <span>Brand &amp; Tax</span>
              </span>
            </button>
          </div>
        </div>

        {/* Footer Owner Identity */}
        <div className={`border-t pt-3 ${s.divider}`}>
          <div className={`${s.tile} flex items-center justify-between gap-2 px-2.5 py-2.5`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${theme.accentGradient} text-xs font-extrabold text-white`}
              >
                {user.name.slice(0, 2).toUpperCase()}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400 ${
                    isLight ? "border-white" : "border-[#060914]"
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className={`truncate text-xs font-bold ${s.headingText}`}>{user.name}</div>
                <div className={`truncate text-[10px] ${s.mutedText}`}>Owner • {user.role}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Logout"
              className={`shrink-0 rounded-lg p-1.5 transition ${
                isLight
                  ? "text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                  : "text-slate-300 hover:bg-rose-500/15 hover:text-rose-200"
              }`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Utility Glass Header */}
        <header className={`sticky top-0 z-30 px-4 sm:px-7 py-3.5 ${s.header}`}>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex lg:hidden h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${theme.accentGradient} text-white`}
              >
                <Crown className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className={`text-lg sm:text-xl font-extrabold tracking-tight ${s.headingText}`}>
                    {headerMeta[tab].title}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      connected
                        ? isLight
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                        : isLight
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-amber-400/30 bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                    <span>{connected ? "Live" : "Polling"}</span>
                  </span>
                </div>
                <p className={`text-[11px] ${s.mutedText}`}>{headerMeta[tab].subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Period Range Pill */}
              <div
                className={`inline-flex rounded-xl border p-0.5 text-[11px] font-bold ${
                  isLight
                    ? "border-slate-200 bg-white/80"
                    : "border-white/12 bg-white/[0.04]"
                }`}
              >
                {([1, 7, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setReportDays(d)}
                    className={`rounded-lg px-2.5 py-1.5 transition ${
                      reportDays === d
                        ? isLight
                          ? "bg-slate-900 text-white shadow-xs"
                          : "bg-white/15 text-white shadow-xs"
                        : `${s.mutedText} ${isLight ? "hover:text-slate-950" : "hover:text-white"}`
                    }`}
                  >
                    {d === 1 ? "24h" : `${d}D`}
                  </button>
                ))}
              </div>

              {/* Light / Dark Mode Toggle */}
              <button
                type="button"
                onClick={toggleColorMode}
                title={isLight ? "Switch to Dark Mode" : "Switch to Light Mode"}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold ${s.ghostBtn}`}
              >
                {isLight ? (
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                ) : (
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span className="hidden sm:inline text-[11px]">{isLight ? "Dark" : "Light"}</span>
              </button>

              {/* 5-Theme Switcher */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setThemePickerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold ${s.ghostBtn}`}
                  title="Switch glass theme (5 themes)"
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span className="hidden md:inline text-[11px]">{theme.name}</span>
                </button>
                {themePickerOpen && (
                  <div className={`absolute right-0 mt-2 w-56 p-2 z-50 space-y-1 ${s.popover}`}>
                    <div
                      className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${s.mutedText}`}
                    >
                      Color Palette ({isLight ? "Light" : "Dark"})
                    </div>
                    {(Object.keys(OWNER_THEMES) as OwnerThemeId[]).map((tid) => {
                      const t = getGlassTheme(tid, colorMode);
                      return (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => handleSelectTheme(tid)}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                            themeId === tid
                              ? isLight
                                ? "bg-slate-100 text-slate-950"
                                : "bg-white/15 text-white"
                              : isLight
                                ? "text-slate-700 hover:bg-slate-100/70"
                                : "text-slate-300 hover:bg-white/[0.07]"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`h-3.5 w-3.5 rounded-full bg-gradient-to-tr ${t.swatch}`}
                            />
                            <span>{t.name}</span>
                          </span>
                          {themeId === tid && (
                            <CheckCircle2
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

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className={`rounded-xl p-2 ${s.ghostBtn}`}
                title={soundEnabled ? "Mute chimes" : "Enable chimes"}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => loadAllOwnerData(token, reportDays)}
                className={`rounded-xl p-2 ${s.ghostBtn}`}
                title="Refresh telemetry"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={exportCsv}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${theme.ctaCls}`}
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>

          {/* Mobile Tab Strip */}
          <div className="mt-3 flex lg:hidden gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[
              ...overviewNav,
              { id: "customers" as const, label: "Customers", icon: UserCheck },
              { id: "settings" as const, label: "Brand & Tax", icon: Settings },
            ].map(
              (item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active ? theme.activeNavCls : s.ghostBtn
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              }
            )}
          </div>
        </header>

        {toast && (
          <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 text-xs font-bold ${s.popover}`}>
            {toast}
          </div>
        )}

        {/* ================= GSAP FLIP MORPHING WORKSPACE ================= */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 space-y-4">
          {tab === "customers" ? (
            <div className={`${activePaneCls} p-5 sm:p-6`}>
              <CustomersTab token={token} mode={colorMode} theme={theme} />
            </div>
          ) : tab === "settings" ? (
            <div className={`${activePaneCls} p-5 sm:p-6`}>
              <StaffSettingsTab
                token={token}
                restaurant={data.restaurant}
                onReload={() => loadAllOwnerData(token, reportDays)}
                hideStaffSection
                mode={colorMode}
                theme={theme}
              />
            </div>
          ) : (
            <div data-owner-mode={colorMode} className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* ---------- TOP / RIGHT MORPHING KPI 2x2 / 4x1 ---------- */}
              <div
                className={
                  tab === "finance"
                    ? "lg:col-span-4 lg:order-2 grid grid-cols-1 sm:grid-cols-2 gap-4"
                    : "lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
                }
              >
                {/* PANE: kpi-1 */}
                <div data-flip-id="kpi-1" className={`${activePaneCls} p-4 sm:p-5 flex flex-col justify-between gap-2`}>
                  {tab === "dishes" && topShowcaseItems[0] ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {topShowcaseItems[0].name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            topShowcaseItems[0].isAvailable
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {topShowcaseItems[0].isAvailable ? "In Stock" : "Sold Out"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-white tabular-nums">
                          {formatINR(topShowcaseItems[0].price)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ~{topShowcaseItems[0].prepMinutes ?? 15}m prep
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(-10)} stroke={theme.accentHex} height={32} />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          {tab === "team" ? "Active Staff" : "Gross Revenue"}
                        </span>
                        <TrendingUp className="h-4 w-4 text-emerald-300" />
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black tracking-tight text-white">
                          {tab === "team" ? (
                            <AnimatedMetric value={activeStaff.length} />
                          ) : (
                            <AnimatedMetric value={totalRev} mode="inr" />
                          )}
                        </div>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          {tab === "team" ? "Verified" : `${summary?.paidSessionsCount || 0} bills`}
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(-12)} stroke="#34D399" height={34} />
                    </>
                  )}
                </div>

                {/* PANE: kpi-2 */}
                <div data-flip-id="kpi-2" className={`${activePaneCls} p-4 sm:p-5 flex flex-col justify-between gap-2`}>
                  {tab === "dishes" && topShowcaseItems[1] ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {topShowcaseItems[1].name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            topShowcaseItems[1].isAvailable
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {topShowcaseItems[1].isAvailable ? "In Stock" : "Sold Out"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-white tabular-nums">
                          {formatINR(topShowcaseItems[1].price)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ~{topShowcaseItems[1].prepMinutes ?? 15}m prep
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(0, 10)} stroke={theme.secondaryHex} height={32} />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          {tab === "finance"
                            ? "Online / UPI"
                            : tab === "team"
                            ? "Pending Approvals"
                            : "Live Occupancy"}
                        </span>
                        <Grid2X2 className="h-4 w-4 text-cyan-300" />
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black tracking-tight text-white">
                          {tab === "finance" ? (
                            <AnimatedMetric value={summary?.onlineTotal || 0} mode="inr" />
                          ) : tab === "team" ? (
                            <AnimatedMetric value={pendingStaff.length} />
                          ) : (
                            <span className="tabular-nums">
                              {occupiedTables.length}/{data.tables.length}
                            </span>
                          )}
                        </div>
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                          {tab === "finance"
                            ? `${onlinePct}% share`
                            : tab === "team"
                            ? "Google Queue"
                            : `${occupancyPct}% active`}
                        </span>
                      </div>
                      <GlassSparkline
                        values={hourlyCounts.slice(6, 18)}
                        stroke={theme.secondaryHex}
                        height={34}
                      />
                    </>
                  )}
                </div>

                {/* PANE: kpi-3 */}
                <div data-flip-id="kpi-3" className={`${activePaneCls} p-4 sm:p-5 flex flex-col justify-between gap-2`}>
                  {tab === "dishes" && topShowcaseItems[2] ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {topShowcaseItems[2].name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            topShowcaseItems[2].isAvailable
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {topShowcaseItems[2].isAvailable ? "In Stock" : "Sold Out"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-white tabular-nums">
                          {formatINR(topShowcaseItems[2].price)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ~{topShowcaseItems[2].prepMinutes ?? 15}m prep
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(8, 20)} stroke="#FBBF24" height={32} />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          {tab === "finance"
                            ? "Cash Collected"
                            : tab === "team"
                            ? "Waiter SLA Avg"
                            : tab === "dishes"
                            ? "Published Dishes"
                            : "Kitchen Rounds"}
                        </span>
                        <Layers className="h-4 w-4 text-violet-300" />
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black tracking-tight text-white">
                          {tab === "finance" ? (
                            <AnimatedMetric value={summary?.cashTotal || 0} mode="inr" />
                          ) : tab === "team" ? (
                            <AnimatedMetric value={summary?.avgWaiterResponseSec || 0} suffix="s" />
                          ) : tab === "dishes" ? (
                            <AnimatedMetric value={data.menuItems.length} />
                          ) : (
                            <AnimatedMetric value={summary?.ordersCount || 0} />
                          )}
                        </div>
                        <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                          {tab === "finance"
                            ? `${cashPct}% share`
                            : tab === "dishes"
                            ? `${availableDishesCount} live`
                            : `${activeOrders.length} active`}
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(4, 16)} stroke={theme.accentHex} height={34} />
                    </>
                  )}
                </div>

                {/* PANE: kpi-4 */}
                <div data-flip-id="kpi-4" className={`${activePaneCls} p-4 sm:p-5 flex flex-col justify-between gap-2`}>
                  {tab === "dishes" && topShowcaseItems[3] ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {topShowcaseItems[3].name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            topShowcaseItems[3].isAvailable
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {topShowcaseItems[3].isAvailable ? "In Stock" : "Sold Out"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-white tabular-nums">
                          {formatINR(topShowcaseItems[3].price)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ~{topShowcaseItems[3].prepMinutes ?? 15}m prep
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(12, 24)} stroke="#FB7185" height={32} />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          {tab === "team"
                            ? "Audit Events"
                            : tab === "dishes"
                            ? "Guest Rating"
                            : "GST Collected"}
                        </span>
                        <Receipt className="h-4 w-4 text-amber-300" />
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black tracking-tight text-white">
                          {tab === "team" ? (
                            <AnimatedMetric value={reports?.activityLogs?.length || 0} />
                          ) : tab === "dishes" ? (
                            <span>{summary?.avgRating ? `${summary.avgRating} ★` : "—"}</span>
                          ) : (
                            <AnimatedMetric value={summary?.totalTax || 0} mode="inr" />
                          )}
                        </div>
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {tab === "dishes"
                            ? `${summary?.feedbackCount || 0} reviews`
                            : `Avg ${formatINR(summary?.averageOrderValue || 0)}`}
                        </span>
                      </div>
                      <GlassSparkline values={hourlyCounts.slice(10, 22)} stroke="#FBBF24" height={34} />
                    </>
                  )}
                </div>
              </div>

              {/* ---------- MAIN MORPHING PANE (main-chart) ---------- */}
              <div
                data-flip-id="main-chart"
                className={`${activePaneCls} p-5 sm:p-6 ${
                  tab === "finance"
                    ? "lg:col-span-8 lg:order-1"
                    : tab === "dishes"
                    ? "lg:col-span-8"
                    : tab === "team"
                    ? "lg:col-span-7"
                    : "lg:col-span-8"
                }`}
              >
                {tab === "team" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-bold text-white">Staff Roles &amp; Clearances</h2>
                        <p className="text-xs text-slate-400">
                          Owner-exclusive governance for Owner, Manager, Cashier, Waiter &amp; Kitchen
                        </p>
                      </div>
                      <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-semibold text-white outline-none"
                      >
                        <option value="ALL">All Roles</option>
                        <option value="OWNER">Owner</option>
                        <option value="MANAGER">Manager</option>
                        <option value="CASHIER">Cashier</option>
                        <option value="WAITER">Waiter</option>
                        <option value="KITCHEN">Kitchen</option>
                      </select>
                    </div>

                    <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                      {filteredStaff.length === 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center text-xs text-slate-400">
                          No active staff members for this filter.
                        </div>
                      ) : (
                        filteredStaff.map((member) => {
                          const isSelf = member.id === user.id;
                          return (
                            <div
                              key={member.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3.5"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-white">{member.name}</span>
                                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                    Active
                                  </span>
                                  {isSelf && (
                                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                                      You
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {member.email} • Area: {member.assignedArea}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={member.role}
                                  disabled={isSelf}
                                  onChange={(e) => handleChangeStaffRole(member.id, e.target.value)}
                                  className="rounded-xl border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-bold text-white outline-none disabled:opacity-60"
                                >
                                  <option value="OWNER">OWNER</option>
                                  <option value="MANAGER">MANAGER</option>
                                  <option value="CASHIER">CASHIER</option>
                                  <option value="WAITER">WAITER</option>
                                  <option value="KITCHEN">KITCHEN</option>
                                </select>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleStaffActive(member)}
                                      className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20"
                                    >
                                      Disable
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectOrRemoveStaff(member, false)}
                                      className="rounded-xl border border-rose-400/30 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/10"
                                    >
                                      Remove
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : tab === "dishes" ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-white">Top Performing Dishes</h2>
                        <p className="text-xs text-slate-400">
                          Best sellers by quantity &amp; revenue over the last {reportDays} day(s)
                        </p>
                      </div>
                      <Link
                        href="/manager"
                        className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${theme.badgeCls}`}
                      >
                        Open Menu Studio →
                      </Link>
                    </div>
                    {(reports?.topSellingItems || []).length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-xs text-slate-400">
                        No completed dish sales yet in this window. Orders placed from guest tables
                        will appear here automatically.
                      </div>
                    ) : (
                      <div className="space-y-3 pt-1">
                        {(reports?.topSellingItems || []).slice(0, 6).map((item) => {
                          const maxRev = Math.max(
                            1,
                            ...(reports?.topSellingItems || []).map((i) => i.revenue)
                          );
                          const pct = Math.max(8, Math.round((item.revenue / maxRev) * 100));
                          return (
                            <div key={item.name} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-white">
                                  {item.name}{" "}
                                  <span className="text-slate-400 font-normal">×{item.qty}</span>
                                </span>
                                <span className="font-bold text-cyan-200 tabular-nums">
                                  {formatINR(item.revenue)}
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                                <div
                                  className={`h-full rounded-full bg-gradient-to-r ${theme.accentGradient}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-bold text-white">
                          {tab === "finance"
                            ? "Revenue & Order Velocity Spline"
                            : "24-Hour Order Velocity"}
                        </h2>
                        <p className="text-xs text-slate-400">
                          {tab === "finance"
                            ? `Total ${formatINR(totalRev)} • GST ${formatINR(
                                summary?.totalTax || 0
                              )} (${reportDays}D)`
                            : `Hover curve points to inspect hourly rounds across ${reportDays} day(s)`}
                        </p>
                      </div>
                      <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setChartMetric("orders")}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            chartMetric === "orders" ? "bg-white/15 text-white" : "text-slate-400"
                          }`}
                        >
                          Hourly
                        </button>
                        <button
                          type="button"
                          onClick={() => setChartMetric("cumulative")}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            chartMetric === "cumulative"
                              ? "bg-white/15 text-white"
                              : "text-slate-400"
                          }`}
                        >
                          Cumulative
                        </button>
                      </div>
                    </div>

                    <SplineAreaChart
                      series={chartMetric === "orders" ? hourlySeries : cumulativeSeries}
                      accentHex={theme.accentHex}
                      secondaryHex={theme.secondaryHex}
                      unitSuffix="orders"
                      mode={colorMode}
                    />
                  </div>
                )}
              </div>

              {/* ---------- SIDE LIVE PANE (side-live) ---------- */}
              {tab !== "finance" && (
                <div
                  data-flip-id="side-live"
                  className={`${activePaneCls} p-5 sm:p-6 ${
                    tab === "team" ? "lg:col-span-5" : "lg:col-span-4"
                  }`}
                >
                  {tab === "team" ? (
                    <form onSubmit={handleCreateStaff} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <UserPlus className="h-4 w-4 text-cyan-300" />
                          <span>Add Team Member</span>
                        </h3>
                        <span className="text-[10px] font-bold text-slate-400">DIRECT ACCESS</span>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Full name"
                        value={newStaffName}
                        onChange={(e) => setNewStaffName(e.target.value)}
                        className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/70"
                      />
                      <input
                        type="email"
                        required
                        placeholder="Email address"
                        value={newStaffEmail}
                        onChange={(e) => setNewStaffEmail(e.target.value)}
                        className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/70"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="Temp password"
                          value={newStaffPassword}
                          onChange={(e) => setNewStaffPassword(e.target.value)}
                          className="rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/70"
                        />
                        <input
                          type="text"
                          placeholder="Area (ALL / AC)"
                          value={newStaffArea}
                          onChange={(e) => setNewStaffArea(e.target.value)}
                          className="rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/70"
                        />
                      </div>
                      <div className="flex gap-2 pt-1">
                        <select
                          value={newStaffRole}
                          onChange={(e) => setNewStaffRole(e.target.value)}
                          className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-bold text-white outline-none"
                        >
                          <option value="MANAGER">MANAGER</option>
                          <option value="OWNER">OWNER</option>
                          <option value="CASHIER">CASHIER</option>
                          <option value="WAITER">WAITER</option>
                          <option value="KITCHEN">KITCHEN</option>
                        </select>
                        <button
                          type="submit"
                          className={`rounded-xl px-4 py-2 text-xs font-bold ${theme.ctaCls}`}
                        >
                          Create
                        </button>
                      </div>
                    </form>
                  ) : tab === "dishes" ? (
                    <div className="h-full flex flex-col justify-between space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">Guest Sentiment &amp; SLA</h3>
                        <Star className="h-4 w-4 text-amber-300" />
                      </div>
                      <div className="flex items-center gap-5">
                        <DonutGauge
                          segments={[
                            {
                              value: Math.max(0.1, summary?.avgRating || 0),
                              color: theme.accentHex,
                            },
                            {
                              value: Math.max(0, 5 - (summary?.avgRating || 0)),
                              color: isLight ? "rgba(15,23,42,0.09)" : "rgba(255,255,255,0.08)",
                            },
                          ]}
                          centerValue={summary?.avgRating ? `${summary.avgRating}★` : "—"}
                          centerLabel="Rating"
                          mode={colorMode}
                        />
                        <div className="space-y-2 text-xs">
                          <div>
                            <div className="text-slate-400">Feedback Count</div>
                            <div className="font-bold text-white">
                              {summary?.feedbackCount || 0} submissions
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">Google Review Taps</div>
                            <div className="font-bold text-emerald-300">
                              {summary?.googleReviewClicks || 0} clicks
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col justify-between space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">Today Live</h3>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Live
                        </span>
                      </div>

                      <div className="flex items-center gap-4">
                        <DonutGauge
                          segments={[{ value: Math.max(4, occupancyPct), color: theme.secondaryHex }]}
                          centerValue={`${occupancyPct}%`}
                          centerLabel="Occupied"
                          size={104}
                          mode={colorMode}
                        />
                        <div className="grid grid-cols-2 gap-2 flex-1">
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="text-[10px] text-slate-400">Active</div>
                            <div className="text-sm font-extrabold text-white tabular-nums">
                              {activeOrders.length}
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="text-[10px] text-slate-400">Alerts</div>
                            <div className="text-sm font-extrabold text-amber-200 tabular-nums">
                              {pendingAlerts.length}
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="text-[10px] text-slate-400">Waiter SLA</div>
                            <div className="text-sm font-extrabold text-emerald-300 tabular-nums">
                              {summary?.avgWaiterResponseSec || 0}s
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="text-[10px] text-slate-400">GPS Guard</div>
                            <div className="text-sm font-extrabold text-cyan-300">
                              {data.restaurant.gpsGuardEnabled
                                ? `${data.restaurant.gpsRadiusMeters ?? 100}m`
                                : "Off"}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex h-8 items-end gap-1 pt-2 border-t border-white/10">
                        {hourlyCounts.slice(-16).map((cnt, i) => {
                          const maxC = Math.max(1, ...hourlyCounts.slice(-16));
                          return (
                            <div
                              key={i}
                              className="flex-1 rounded-t bg-gradient-to-t from-indigo-500/40 to-cyan-300/80"
                              style={{ height: `${Math.max(18, Math.round((cnt / maxC) * 100))}%` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ---------- BOTTOM ROW: 3 MORPHING GLASS PANES ---------- */}
              <div
                className={
                  tab === "finance"
                    ? "lg:col-span-12 lg:order-3 grid grid-cols-1 gap-4 lg:grid-cols-12"
                    : "lg:col-span-12 grid grid-cols-1 gap-4 lg:grid-cols-12"
                }
              >
                {/* BOTTOM PANE 1 (bottom-1) */}
                <div
                  data-flip-id="bottom-1"
                  className={`${activePaneCls} p-5 space-y-3 ${
                    tab === "finance" ? "lg:col-span-5" : tab === "dishes" ? "lg:col-span-6" : "lg:col-span-4"
                  }`}
                >
                  {tab === "finance" ? (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">
                          Active Settlements ({data.activeSessions.length})
                        </h3>
                        <Banknote className="h-4 w-4 text-emerald-300" />
                      </div>
                      {data.activeSessions.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5 text-xs text-slate-400">
                          No open or pending settlements right now.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                          {data.activeSessions.map((sess) => (
                            <div
                              key={sess.id}
                              className="rounded-xl border border-white/10 bg-white/[0.035] p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="text-xs font-bold text-white">
                                    Table {sess.table?.number} ({sess.table?.area})
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {formatTime(sess.startedAt)} • {sess.status}
                                  </div>
                                </div>
                                <div className="text-sm font-black text-cyan-200 tabular-nums">
                                  {formatINR(sess.total)}
                                </div>
                              </div>
                              {sess.status !== "PAID" && sess.total > 0 && (
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleMarkCashPaid(sess.id)}
                                    className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-emerald-400"
                                  >
                                    Mark Paid (Cash)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDiscountTarget(sess)}
                                    className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-white"
                                  >
                                    Discount
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : tab === "dishes" ? (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">Category Inventory</h3>
                        <span className="text-xs text-slate-400">
                          {data.categories.length} categories
                        </span>
                      </div>
                      {data.categories.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5 text-xs text-slate-400">
                          No categories created yet. Add dishes from Manager → Menu Studio.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {data.categories.map((cat) => {
                            const catItems = data.menuItems.filter((m) => m.categoryId === cat.id);
                            const avail = catItems.filter((m) => m.isAvailable).length;
                            const pct =
                              catItems.length > 0 ? Math.round((avail / catItems.length) * 100) : 0;
                            return (
                              <div key={cat.id} className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span className="font-semibold text-white">{cat.name}</span>
                                  <span className="text-slate-400">
                                    {avail}/{catItems.length} live
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                  <div
                                    className="h-full rounded-full bg-emerald-400"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <UserCheck className="h-4 w-4 text-cyan-300" />
                          <span>Access Approvals</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => switchTab("team")}
                          className="text-[11px] font-semibold text-cyan-300 hover:underline"
                        >
                          Manage Team
                        </button>
                      </div>
                      {pendingStaff.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-400">
                          No pending Google Manager signup requests.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-52 overflow-y-auto">
                          {pendingStaff.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-white">{s.name}</div>
                                <div className="truncate text-[11px] text-amber-200/80">
                                  {s.email} • {s.role}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleStaffActive(s)}
                                  className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-emerald-400"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectOrRemoveStaff(s, true)}
                                  className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20"
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* BOTTOM PANE 2 (bottom-2) */}
                <div
                  data-flip-id="bottom-2"
                  className={`${activePaneCls} p-5 space-y-3 ${
                    tab === "finance" ? "lg:col-span-4" : tab === "dishes" ? "lg:col-span-6" : "lg:col-span-4"
                  }`}
                >
                  {tab === "finance" ? (
                    <>
                      <h3 className="text-sm font-bold text-white">Verified Payments Ledger</h3>
                      {!reports?.recentPayments || reports.recentPayments.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5 text-xs text-slate-400">
                          No settled payments in this period.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {reports.recentPayments.slice(0, 6).map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-mono text-[11px] text-white truncate">
                                  {p.providerOrderId}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {p.paymentChannel || p.method} • {p.paidAt ? formatTime(p.paidAt) : "—"}
                                </div>
                              </div>
                              <span className="font-bold text-emerald-300 tabular-nums">
                                {formatINR(p.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : tab === "team" ? (
                    <>
                      <h3 className="text-sm font-bold text-white">Staff Role Mix</h3>
                      <div className="flex items-center gap-4">
                        <DonutGauge
                          segments={roleCounts}
                          centerValue={String(activeStaff.length)}
                          centerLabel="Staff"
                          size={104}
                          mode={colorMode}
                        />
                        <div className="space-y-1.5 flex-1 text-xs">
                          {roleCounts.map((rc) => (
                            <div key={rc.label} className="flex items-center justify-between">
                              <span className="flex items-center gap-2 text-slate-300">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: rc.color }}
                                />
                                <span>{rc.label}</span>
                              </span>
                              <span className="font-bold text-white tabular-nums">{rc.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : tab === "dishes" ? (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">Live Menu Snapshot</h3>
                        <span className="text-xs text-slate-400">Prep ETA &amp; Pricing</span>
                      </div>
                      {data.menuItems.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5 text-xs text-slate-400">
                          No dishes added yet.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {data.menuItems.slice(0, 8).map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                    item.isVeg ? "bg-emerald-400" : "bg-rose-400"
                                  }`}
                                />
                                <span className="truncate font-semibold text-white">
                                  {item.name}
                                </span>
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 shrink-0">
                                  <Clock className="h-3 w-3" />
                                  {item.prepMinutes ?? 15}m
                                </span>
                              </div>
                              <span className="font-bold text-cyan-200 shrink-0 tabular-nums">
                                {formatINR(item.price)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <h3 className="text-sm font-bold text-white">Payment Channel Mix</h3>
                      <div className="space-y-3 pt-1">
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-300">Online / UPI ({onlinePct}%)</span>
                            <span className="font-bold text-emerald-300 tabular-nums">
                              {formatINR(summary?.onlineTotal || 0)}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 flex">
                            <div
                              className="bg-gradient-to-r from-emerald-400 to-cyan-400 h-full transition-all duration-700"
                              style={{ width: `${onlinePct}%` }}
                            />
                            <div
                              className="bg-gradient-to-r from-amber-400 to-orange-500 h-full transition-all duration-700"
                              style={{ width: `${cashPct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-300">Cash ({cashPct}%)</span>
                            <span className="font-bold text-amber-200 tabular-nums">
                              {formatINR(summary?.cashTotal || 0)}
                            </span>
                          </div>
                        </div>

                        <div className="border-t border-white/10 pt-3 flex items-center justify-between text-xs">
                          <span className="text-slate-400">Open Alerts</span>
                          <span className="font-bold text-white">
                            {pendingAlerts.length} pending
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* BOTTOM PANE 3 (bottom-3) — hidden cleanly in Dishes view */}
                {tab !== "dishes" && (
                  <div
                    data-flip-id="bottom-3"
                    className={`${activePaneCls} p-5 space-y-3 ${
                      tab === "finance" ? "lg:col-span-3" : "lg:col-span-4"
                    }`}
                  >
                    {tab === "finance" ? (
                      <>
                        <h3 className="text-sm font-bold text-white">Channel Split</h3>
                        <div className="flex flex-col items-center gap-3 pt-1">
                          <DonutGauge
                            segments={[
                              { value: summary?.onlineTotal || 0, color: isLight ? "#059669" : "#34D399" },
                              { value: summary?.cashTotal || 0, color: isLight ? "#D97706" : "#FBBF24" },
                              { value: summary?.totalTax || 0, color: theme.accentHex },
                            ]}
                            centerValue={`${onlinePct}%`}
                            centerLabel="Online"
                            size={112}
                            mode={colorMode}
                          />
                          <div className="w-full space-y-1 text-[11px]">
                            <div className="flex justify-between">
                              <span className="text-emerald-300">● Online / UPI</span>
                              <span className="font-bold text-white">
                                {formatINR(summary?.onlineTotal || 0)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-amber-300">● Cash</span>
                              <span className="font-bold text-white">
                                {formatINR(summary?.cashTotal || 0)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-indigo-300">● GST Tax</span>
                              <span className="font-bold text-white">
                                {formatINR(summary?.totalTax || 0)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : tab === "team" ? (
                      <>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <Activity className="h-4 w-4 text-emerald-300" />
                          <span>Security &amp; Audit Log</span>
                        </h3>
                        <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                          {(reports?.activityLogs || []).slice(0, 10).map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-cyan-200">{log.userName}</span>{" "}
                                <span className="text-slate-300">
                                  {log.action.replace(/_/g, " ")}
                                </span>
                              </div>
                              <span className="shrink-0 text-slate-500">
                                {formatTime(log.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <BellRing className="h-4 w-4 text-amber-300" />
                            <span>Kitchen &amp; Alerts</span>
                          </h3>
                          <Link
                            href="/kds"
                            className="text-[11px] font-semibold text-cyan-300 hover:underline"
                          >
                            Open KDS
                          </Link>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {(["RECEIVED", "ACCEPTED", "PREPARING", "READY"] as const).map((st) => {
                            const count = activeOrders.filter((o) => o.status === st).length;
                            return (
                              <div
                                key={st}
                                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                              >
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {st}
                                </div>
                                <div className="text-lg font-black text-white tabular-nums">
                                  {count}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {pendingAlerts.length > 0 && (
                          <div className="pt-1 space-y-1.5">
                            {pendingAlerts.slice(0, 2).map((al) => (
                              <div
                                key={al.id}
                                className="flex items-center justify-between rounded-xl border border-orange-400/25 bg-orange-500/10 px-3 py-2 text-[11px]"
                              >
                                <span className="truncate text-white font-semibold">
                                  T{al.table?.number || "?"} • {al.type.replace(/_/g, " ")} (
                                  {formatElapsed(al.createdAt, nowMs)})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAlertAction(al.id, "RESOLVED")}
                                  className="ml-2 shrink-0 rounded-md bg-emerald-500 px-2 py-0.5 font-bold text-stone-950"
                                >
                                  Resolve
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================= CTRL+K COMMAND PALETTE ================= */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 backdrop-blur-md p-4 pt-20"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className={`w-full max-w-lg overflow-hidden ${s.popover}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center gap-3 border-b px-4 py-3.5 ${s.divider}`}>
              <Command className="h-4 w-4" style={{ color: theme.accentHex }} />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Jump to workspace, switch theme, or export CSV…"
                className={`flex-1 bg-transparent text-sm outline-none ${s.headingText} ${
                  isLight ? "placeholder:text-slate-400" : "placeholder:text-slate-500"
                }`}
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className={`rounded-lg p-1 ${s.mutedText}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className={`max-h-80 overflow-y-auto p-2 space-y-1 ${s.scrollCls}`}>
              {commandActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={act.action}
                  className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left text-xs transition ${
                    isLight ? "hover:bg-slate-100" : "hover:bg-white/[0.08]"
                  }`}
                >
                  <span className={`font-bold ${s.headingText}`}>{act.label}</span>
                  <span className={`text-[11px] ${s.mutedText}`}>{act.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= APPLY DISCOUNT MODAL ================= */}
      {discountTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setDiscountTarget(null)}
        >
          <form
            onSubmit={handleApplyDiscount}
            className={`${s.modal} w-full max-w-sm p-6 space-y-4`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className={`font-bold text-base flex items-center gap-2 ${s.headingText}`}>
              <ShieldCheck className="h-4 w-4" style={{ color: theme.accentHex }} />
              <span>Apply Discount • Table {discountTarget.table?.number}</span>
            </h3>
            <div className="space-y-1">
              <label className={`text-xs font-semibold ${s.mutedText}`}>Amount (₹)</label>
              <input
                type="number"
                min={0}
                step="1"
                required
                value={discountAmt}
                onChange={(e) => setDiscountAmt(e.target.value)}
                className={s.input}
              />
            </div>
            <div className="space-y-1">
              <label className={`text-xs font-semibold ${s.mutedText}`}>Reason</label>
              <input
                type="text"
                required
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                className={s.input}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className={`flex-1 rounded-xl py-2.5 text-xs font-bold ${s.ghostBtn}`}
              >
                Cancel
              </button>
              <button type="submit" className={`flex-1 rounded-xl py-2.5 text-xs font-bold ${theme.ctaCls}`}>
                Apply
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function OwnerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060914] flex flex-col items-center justify-center gap-3 text-slate-300">
          <Sparkles className="h-6 w-6 animate-pulse text-indigo-300" />
          <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">
            Loading Owner Executive Suite…
          </p>
        </div>
      }
    >
      <OwnerDashboardInner />
    </Suspense>
  );
}
