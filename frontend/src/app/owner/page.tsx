"use client";

import React, { Suspense, useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { io, Socket } from "socket.io-client";
import { createAuthClient } from "@neon/auth";
import {
  Activity,
  ArrowUpRight,
  Banknote,
  BellRing,
  CheckCircle2,
  ChefHat,
  Command,
  Crown,
  Download,
  Grid2X2,
  Layers,
  LayoutDashboard,
  LogOut,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Star,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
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
import { OwnerAuthGate } from "@/components/owner/OwnerAuthGate";

type OwnerTab = "overview" | "finance" | "team" | "settings";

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

const GLASS_CARD =
  "rounded-3xl border border-white/10 bg-white/[0.045] backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]";

function OwnerDashboardInner() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [reports, setReports] = useState<ReportsOverviewData | null>(null);
  const [staffList, setStaffList] = useState<StaffRow[]>([]);
  const [reportDays, setReportDays] = useState<1 | 7 | 30>(7);

  const [tab, setTab] = useState<OwnerTab>("overview");
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");

  const [discountTarget, setDiscountTarget] = useState<TableSession | null>(null);
  const [discountAmt, setDiscountAmt] = useState("50");
  const [discountReason, setDiscountReason] = useState("Owner courtesy discount");
  const [toast, setToast] = useState("");

  // Inline Staff Create State in Team Governance tab
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [newStaffRole, setNewStaffRole] = useState("MANAGER");
  const [newStaffArea, setNewStaffArea] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [loadError, setLoadError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const loadAllOwnerData = useCallback(
    async (authToken: string, days: number) => {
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
    },
    []
  );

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

  // Live 1s clock for SLA timers
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Keyboard Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Real-time Socket.IO + fallback polling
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

    socket.on("order:new", (order: Order) => {
      if (soundEnabled) playAlertChime("order");
      showToast(`New order received • Table ${order.table?.number || ""}`);
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    socket.on("order:updated", () => {
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    socket.on("alert:new", (alert: ServiceRequest) => {
      if (soundEnabled) playAlertChime("waiter");
      showToast(
        `${alert.type.replace(/_/g, " ")} • Table ${alert.table?.number || ""}`
      );
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    socket.on("alert:updated", () => {
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    socket.on("table:updated", () => {
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    socket.on("staff:updated", (payload?: { type?: string; name?: string }) => {
      if (payload?.type === "SIGNUP_PENDING") {
        if (soundEnabled) playAlertChime("waiter");
        showToast(`New Google Manager request: ${payload.name || "Staff"}`);
      }
      loadAllOwnerData(token, reportDays).catch(() => {});
    });

    const poll = setInterval(() => {
      loadAllOwnerData(token, reportDays).catch(() => {});
    }, 15000);

    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [token, user, soundEnabled, reportDays, loadAllOwnerData, showToast]);

  const handleLogout = () => {
    localStorage.removeItem("naveen_staff_token");
    localStorage.removeItem("naveen_staff_user");
    const neonUrl = process.env.NEXT_PUBLIC_NEON_AUTH_URL;
    if (neonUrl) {
      try {
        createAuthClient(neonUrl).signOut().catch(() => {});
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
    await apiFetch(`/api/manager/alerts/${alertId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
    await loadAllOwnerData(token, reportDays);
    showToast(`Alert ${status.toLowerCase()}`);
  };

  const handleMarkCashPaid = async (sessionId: string) => {
    await apiFetch(`/api/manager/sessions/${sessionId}/mark-cash-paid`, {
      method: "POST",
      token,
    });
    await loadAllOwnerData(token, reportDays);
    showToast("Session marked PAID (Cash)");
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

  const pendingStaff = useMemo(
    () => staffList.filter((s) => !s.isActive),
    [staffList]
  );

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
                  if (token) loadAllOwnerData(token, reportDays).catch((e) => setLoadError(String(e)));
                }}
                className="rounded-xl bg-amber-200 px-4 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-100"
              >
                Retry Connection
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.1]"
              >
                Sign In Again
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Sparkles className="h-6 w-6 animate-pulse text-amber-400" />
            <p className="text-xs font-semibold tracking-widest uppercase text-stone-400">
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
    data.tables.length > 0
      ? Math.round((occupiedTables.length / data.tables.length) * 100)
      : 0;

  const summary = reports?.summary;
  const totalRev = summary?.totalRevenue || 0;
  const onlinePct = totalRev > 0 ? Math.round(((summary?.onlineTotal || 0) / totalRev) * 100) : 0;
  const cashPct = totalRev > 0 ? 100 - onlinePct : 0;

  const hourly = reports?.hourlyDistribution || Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  const maxHourOrders = Math.max(1, ...hourly.map((h) => h.orders));

  const navItems: Array<{
    id: OwnerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: "overview",
      label: "Command",
      icon: Crown,
      badge: pendingStaff.length || undefined,
    },
    { id: "finance", label: "Finance & GST", icon: Wallet },
    { id: "team", label: "Team & Audit", icon: Users },
    { id: "settings", label: "Brand & Tax", icon: Settings },
  ];

  const commandActions = [
    ...navItems.map((item) => ({
      id: `nav-${item.id}`,
      label: `Open ${item.label}`,
      hint: "Navigate workspace",
      action: () => {
        setTab(item.id);
        setCommandOpen(false);
      },
    })),
    {
      id: "action-csv",
      label: "Download GST Settlement CSV",
      hint: "Export financial ledger",
      action: () => {
        exportCsv();
        setCommandOpen(false);
      },
    },
    {
      id: "action-kds",
      label: "Launch Kitchen Display (KDS)",
      hint: "Open /kds",
      action: () => router.push("/kds"),
    },
    {
      id: "action-manager",
      label: "Switch to Floor Manager Console",
      hint: "Open /manager",
      action: () => router.push("/manager"),
    },
  ].filter(
    (a) =>
      !commandQuery.trim() ||
      a.label.toLowerCase().includes(commandQuery.toLowerCase()) ||
      a.hint.toLowerCase().includes(commandQuery.toLowerCase())
  );

  const filteredStaff = staffList.filter(
    (s) => s.isActive && (roleFilter === "ALL" || s.role === roleFilter)
  );

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#070606] text-stone-100 flex">
      {/* Ambient Obsidian Glass Aurora Background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-[520px] w-[520px] rounded-full bg-amber-500/12 blur-[140px]" />
        <div className="absolute top-1/3 -right-32 h-[480px] w-[480px] rounded-full bg-orange-600/10 blur-[150px]" />
        <div className="absolute -bottom-40 left-10 h-[440px] w-[440px] rounded-full bg-emerald-500/10 blur-[140px]" />
      </div>

      {/* Frosted Left Navigation Sidebar (Desktop) */}
      <aside className="relative z-20 hidden lg:flex w-68 shrink-0 flex-col justify-between border-r border-white/10 bg-white/[0.025] backdrop-blur-2xl p-5">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 text-stone-950 shadow-lg">
              <Crown className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-white">
                {data.restaurant.name}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                <span>Owner Executive</span>
              </div>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-r from-amber-300/20 to-orange-500/15 text-amber-100 border border-amber-300/30 shadow-sm"
                      : "text-stone-400 hover:bg-white/[0.05] hover:text-stone-100 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 ${active ? "text-amber-300" : "text-stone-400"}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-black text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Workspace Switchers */}
        <div className="space-y-2 border-t border-white/10 pt-4">
          <Link
            href="/manager"
            className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.08] transition"
          >
            <span className="flex items-center gap-2">
              <LayoutDashboard className="h-3.5 w-3.5 text-amber-300" />
              <span>Floor Console</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-stone-400" />
          </Link>
          <Link
            href="/kds"
            className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.08] transition"
          >
            <span className="flex items-center gap-2">
              <ChefHat className="h-3.5 w-3.5 text-orange-400" />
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

      {/* Main Glass Workspace Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Glass Command Bar */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070606]/75 backdrop-blur-xl px-4 sm:px-7 py-3.5">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex lg:hidden h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-600 text-stone-950">
                <Crown className="h-4 w-4" />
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
                    <span>{connected ? "Live Sync" : "Polling"}</span>
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-stone-400">
                  Signed in as {user.name} • Real-time restaurant telemetry
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Ctrl+K Command Palette Trigger */}
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden md:inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-stone-300 hover:bg-white/[0.09] transition"
              >
                <Search className="h-3.5 w-3.5 text-amber-300" />
                <span>Quick Command…</span>
                <kbd className="rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 text-[10px] font-bold text-stone-400">
                  Ctrl K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className="rounded-2xl border border-white/10 bg-white/[0.05] p-2 text-stone-300 hover:bg-white/[0.1] transition"
                title={soundEnabled ? "Mute chimes" : "Enable chimes"}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => loadAllOwnerData(token, reportDays)}
                className="rounded-2xl border border-white/10 bg-white/[0.05] p-2 text-stone-300 hover:bg-white/[0.1] transition"
                title="Refresh telemetry"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Glass Tab Strip */}
          <div className="mt-3 flex lg:hidden gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-amber-200 text-stone-950"
                      : "border border-white/10 bg-white/[0.04] text-stone-300"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="rounded-full bg-orange-600 px-1.5 text-[10px] text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </header>

        {/* Live Floating Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-amber-300/35 bg-stone-950/90 backdrop-blur-xl px-4 py-3 text-xs font-bold text-amber-100 shadow-2xl">
            {toast}
          </div>
        )}

        {/* Content Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-7 space-y-6">
          {/* ================= OVERVIEW TAB ================= */}
          {tab === "overview" && (
            <div className="space-y-6">
              {/* Header Period Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    Executive Pulse
                  </p>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    Good service, {user.name.split(" ")[0]}. Here&apos;s your restaurant live.
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-2xl border border-white/10 bg-white/[0.04] p-1">
                    {([1, 7, 30] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setReportDays(d)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          reportDays === d
                            ? "bg-amber-200 text-stone-950"
                            : "text-stone-400 hover:text-white"
                        }`}
                      >
                        {d === 1 ? "24h" : `${d}D`}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={exportCsv}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-stone-100 hover:bg-white/[0.12] transition"
                  >
                    <Download className="h-3.5 w-3.5 text-amber-300" />
                    <span className="hidden sm:inline">Export CSV</span>
                  </button>
                </div>
              </div>

              {/* 4 Glassmorphic Executive KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className={`${GLASS_CARD} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-400">Gross Revenue</span>
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                    {formatINR(summary?.totalRevenue || 0)}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span>{summary?.paidSessionsCount || 0} settled bills</span>
                    <span className="text-emerald-300 font-semibold">
                      Avg {formatINR(summary?.averageOrderValue || 0)}
                    </span>
                  </div>
                </div>

                <div className={`${GLASS_CARD} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-400">Live Occupancy</span>
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                      <Grid2X2 className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                      {occupiedTables.length}/{data.tables.length}
                    </span>
                    <span className="text-xs font-bold text-amber-200">{occupancyPct}% active</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                      style={{ width: `${occupancyPct}%` }}
                    />
                  </div>
                </div>

                <div className={`${GLASS_CARD} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-400">GST Collected</span>
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/15 text-orange-300">
                      <Receipt className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                    {formatINR(summary?.totalTax || 0)}
                  </div>
                  <div className="text-[11px] text-stone-400">
                    {summary?.ordersCount || 0} completed kitchen rounds
                  </div>
                </div>

                <div className={`${GLASS_CARD} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-400">Guest Rating &amp; SLA</span>
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                      <Star className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                      {summary?.avgRating ? `${summary.avgRating} ★` : "—"}
                    </span>
                    <span className="text-xs text-stone-400">
                      ({summary?.feedbackCount || 0} reviews)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span>Waiter avg: {summary?.avgWaiterResponseSec || 0}s</span>
                    <span className="text-amber-200">
                      {summary?.googleReviewClicks || 0} Google clicks
                    </span>
                  </div>
                </div>
              </div>

              {/* Charts + Payment Split Row */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* 24-Hour Order Velocity Chart */}
                <div className={`${GLASS_CARD} lg:col-span-8 p-6 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-white">24-Hour Order Velocity</h3>
                      <p className="text-xs text-stone-400">
                        Hourly order volume across the last {reportDays} day(s)
                      </p>
                    </div>
                    {hoveredHour !== null && (
                      <div className="rounded-xl border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">
                        {String(hoveredHour).padStart(2, "0")}:00 —{" "}
                        {hourly[hoveredHour]?.orders || 0} orders
                      </div>
                    )}
                  </div>

                  <div className="flex h-40 items-end gap-1.5 pt-4">
                    {hourly.map((h) => {
                      const heightPct = Math.max(8, Math.round((h.orders / maxHourOrders) * 100));
                      const active = hoveredHour === h.hour;
                      return (
                        <div
                          key={h.hour}
                          onMouseEnter={() => setHoveredHour(h.hour)}
                          onMouseLeave={() => setHoveredHour(null)}
                          className="group flex flex-1 flex-col items-center gap-1.5 h-full justify-end cursor-pointer"
                        >
                          <div
                            className={`w-full rounded-t-lg transition-all duration-200 ${
                              h.orders === 0
                                ? "bg-white/[0.06]"
                                : active
                                  ? "bg-gradient-to-t from-orange-500 to-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.45)]"
                                  : "bg-gradient-to-t from-orange-600/75 to-amber-400/80"
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                          {h.hour % 4 === 0 && (
                            <span className="text-[10px] font-medium text-stone-500">
                              {h.hour}h
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Settlement Mix & Top Sellers */}
                <div className={`${GLASS_CARD} lg:col-span-4 p-6 flex flex-col justify-between space-y-5`}>
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-white">Payment Channel Mix</h3>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-stone-300">
                          Online / UPI ({onlinePct}%)
                        </span>
                        <span className="font-bold text-emerald-300">
                          {formatINR(summary?.onlineTotal || 0)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 flex">
                        <div
                          className="bg-gradient-to-r from-emerald-400 to-teal-400 h-full"
                          style={{ width: `${onlinePct}%` }}
                        />
                        <div
                          className="bg-gradient-to-r from-amber-400 to-orange-500 h-full"
                          style={{ width: `${cashPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-stone-300">Cash ({cashPct}%)</span>
                        <span className="font-bold text-amber-200">
                          {formatINR(summary?.cashTotal || 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-white/10 pt-4 space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-stone-400">
                      Top Dishes
                    </div>
                    {(reports?.topSellingItems || []).slice(0, 3).length === 0 ? (
                      <p className="text-xs text-stone-500">No dish sales recorded yet.</p>
                    ) : (
                      (reports?.topSellingItems || []).slice(0, 3).map((item) => (
                        <div key={item.name} className="flex items-center justify-between text-xs">
                          <span className="truncate text-stone-200 pr-2">
                            {item.name}{" "}
                            <span className="text-stone-500">×{item.qty}</span>
                          </span>
                          <span className="font-bold text-amber-200 shrink-0">
                            {formatINR(item.revenue)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Action Spotlight: Pending Approvals, Live Alerts & Kitchen Stages */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Pending Google Manager Approvals */}
                <div className={`${GLASS_CARD} p-6 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-amber-300" />
                      <span>Access Approvals</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab("team")}
                      className="text-[11px] font-semibold text-amber-300 hover:underline"
                    >
                      Manage Team
                    </button>
                  </div>
                  {pendingStaff.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-stone-400">
                      No pending staff signup requests.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {pendingStaff.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3"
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
                              className="rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-stone-950 hover:bg-emerald-400"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectOrRemoveStaff(s, true)}
                              className="rounded-xl border border-red-400/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-bold text-red-200 hover:bg-red-500/20"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Service Alerts */}
                <div className={`${GLASS_CARD} p-6 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <BellRing className="h-4 w-4 text-orange-400" />
                      <span>Live Waiter &amp; Bill Alerts</span>
                    </h3>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-stone-200">
                      {pendingAlerts.length} open
                    </span>
                  </div>
                  {pendingAlerts.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-stone-400">
                      All guest service requests are resolved.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {pendingAlerts.slice(0, 3).map((al) => (
                        <div
                          key={al.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-orange-400/25 bg-orange-500/10 p-3"
                        >
                          <div>
                            <div className="text-xs font-bold text-white">
                              Table {al.table?.number || "?"} • {al.type.replace(/_/g, " ")}
                            </div>
                            <div className="text-[11px] text-stone-300">
                              {formatElapsed(al.createdAt, nowMs)} ago
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAlertAction(al.id, "RESOLVED")}
                            className="rounded-xl bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-stone-950"
                          >
                            Resolve
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Kitchen Stage Pipeline */}
                <div className={`${GLASS_CARD} p-6 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Layers className="h-4 w-4 text-emerald-300" />
                      <span>Kitchen Pipeline</span>
                    </h3>
                    <Link
                      href="/kds"
                      className="text-[11px] font-semibold text-amber-300 hover:underline"
                    >
                      Open KDS
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(["RECEIVED", "ACCEPTED", "PREPARING", "READY"] as const).map((st) => {
                      const count = activeOrders.filter((o) => o.status === st).length;
                      return (
                        <div
                          key={st}
                          className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                        >
                          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                            {st}
                          </div>
                          <div className="mt-1 text-xl font-black text-white">{count}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= FINANCE & GST LEDGER ================= */}
          {tab === "finance" && (
            <div className="space-y-6">
              <div className={`${GLASS_CARD} p-6 space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Active Table Settlements ({data.activeSessions.length})
                    </h2>
                    <p className="text-xs text-stone-400">
                      Collect cash payments, apply courtesy discounts, and monitor GST totals
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-200 px-3.5 py-2 text-xs font-bold text-stone-950"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Settlement CSV</span>
                  </button>
                </div>

                {data.activeSessions.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-xs text-stone-400">
                    No active or pending settlements right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {data.activeSessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm font-extrabold text-white">
                              Table {sess.table?.number} ({sess.table?.area})
                            </div>
                            <div className="text-xs text-stone-400">
                              Started {formatTime(sess.startedAt)} • {sess.status}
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

                        <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                          {sess.status !== "PAID" && sess.total > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMarkCashPaid(sess.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                              >
                                <Banknote className="h-3.5 w-3.5" />
                                <span>Mark Paid (Cash)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDiscountTarget(sess)}
                                className="rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-white"
                              >
                                Apply Discount
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/25 px-3 py-1.5 text-xs font-bold text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Settled</span>
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Verified Payments Transaction Ledger */}
              <div className={`${GLASS_CARD} p-6 space-y-4`}>
                <h3 className="text-base font-bold text-white">Verified Payments Ledger</h3>
                {!reports?.recentPayments || reports.recentPayments.length === 0 ? (
                  <p className="text-xs text-stone-400">No settled payments in this period.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-stone-400 uppercase tracking-wider text-[10px]">
                          <th className="py-2.5 pr-4">Order ID</th>
                          <th className="py-2.5 pr-4">Method</th>
                          <th className="py-2.5 pr-4">Channel</th>
                          <th className="py-2.5 pr-4">Amount</th>
                          <th className="py-2.5 pr-4">Paid At</th>
                          <th className="py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {reports.recentPayments.map((p) => (
                          <tr key={p.id} className="text-stone-200">
                            <td className="py-3 pr-4 font-mono text-[11px]">{p.providerOrderId}</td>
                            <td className="py-3 pr-4 font-semibold">{p.method}</td>
                            <td className="py-3 pr-4">{p.paymentChannel || "—"}</td>
                            <td className="py-3 pr-4 font-bold text-amber-200">
                              {formatINR(p.amount)}
                            </td>
                            <td className="py-3 pr-4 text-stone-400">
                              {p.paidAt ? formatTime(p.paidAt) : "—"}
                            </td>
                            <td className="py-3">
                              <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                {p.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TEAM GOVERNANCE & AUDIT LOG ================= */}
          {tab === "team" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Staff Governance Table */}
                <div className={`${GLASS_CARD} lg:col-span-7 p-6 space-y-5`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-white">Staff Roles &amp; Access</h2>
                      <p className="text-xs text-stone-400">
                        Owner-exclusive control over Owner, Manager, Cashier, Waiter &amp; Kitchen
                        accounts
                      </p>
                    </div>
                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="rounded-xl border border-white/15 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white outline-none"
                    >
                      <option value="ALL">All Roles</option>
                      <option value="OWNER">Owner</option>
                      <option value="MANAGER">Manager</option>
                      <option value="CASHIER">Cashier</option>
                      <option value="WAITER">Waiter</option>
                      <option value="KITCHEN">Kitchen</option>
                    </select>
                  </div>

                  <div className="space-y-2.5">
                    {filteredStaff.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center text-xs text-stone-400">
                        No active staff members for this filter. Pending requests can be accepted
                        from Command → Access Approvals.
                      </div>
                    ) : (
                      filteredStaff.map((member) => {
                        const isSelf = member.id === user.id;
                        return (
                          <div
                            key={member.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-white">{member.name}</span>
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                  Active
                                </span>
                                {isSelf && (
                                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-stone-300">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-stone-400">
                                {member.email} • Area: {member.assignedArea}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={member.role}
                                disabled={isSelf}
                                onChange={(e) => handleChangeStaffRole(member.id, e.target.value)}
                                className="rounded-xl border border-white/15 bg-stone-900 px-2.5 py-1.5 text-xs font-bold text-amber-200 outline-none disabled:opacity-60"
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
                                    className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
                                  >
                                    Disable
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectOrRemoveStaff(member, false)}
                                    className="rounded-xl border border-red-400/30 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/10"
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

                {/* Add Staff Form + Audit Stream */}
                <div className="lg:col-span-5 space-y-5">
                  <form onSubmit={handleCreateStaff} className={`${GLASS_CARD} p-6 space-y-3`}>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-amber-300" />
                      <span>Add Team Member</span>
                    </h3>
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Temp password"
                        value={newStaffPassword}
                        onChange={(e) => setNewStaffPassword(e.target.value)}
                        className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                      />
                      <input
                        type="text"
                        placeholder="Area (ALL / AC)"
                        value={newStaffArea}
                        onChange={(e) => setNewStaffArea(e.target.value)}
                        className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                      />
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={newStaffRole}
                        onChange={(e) => setNewStaffRole(e.target.value)}
                        className="flex-1 rounded-xl border border-white/15 bg-stone-900 px-3 py-2 text-xs font-bold text-white outline-none"
                      >
                        <option value="MANAGER">MANAGER</option>
                        <option value="OWNER">OWNER</option>
                        <option value="CASHIER">CASHIER</option>
                        <option value="WAITER">WAITER</option>
                        <option value="KITCHEN">KITCHEN</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded-xl bg-amber-200 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-100"
                      >
                        Create Account
                      </button>
                    </div>
                  </form>

                  <div className={`${GLASS_CARD} p-6 space-y-3`}>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Activity className="h-4 w-4 text-emerald-300" />
                      <span>Security &amp; Activity Log</span>
                    </h3>
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {(reports?.activityLogs || []).slice(0, 15).map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-amber-200">{log.userName}</span>{" "}
                            <span className="text-stone-300">{log.action.replace(/_/g, " ")}</span>
                          </div>
                          <span className="shrink-0 text-stone-500">
                            {formatTime(log.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= BRAND & TAX SETTINGS (WITHOUT DUPLICATE STAFF SECTION) ================= */}
          {tab === "settings" && (
            <div className="rounded-3xl border border-white/15 bg-white/95 p-5 sm:p-6 text-stone-900 shadow-2xl">
              <StaffSettingsTab
                token={token}
                restaurant={data.restaurant}
                onReload={() => loadAllOwnerData(token, reportDays)}
                hideStaffSection
              />
            </div>
          )}
        </main>
      </div>

      {/* ================= CTRL+K COMMAND PALETTE ================= */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-md p-4 pt-20"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#120F0D]/95 backdrop-blur-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
              <Command className="h-4 w-4 text-amber-300" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Type a workspace or action (e.g. Finance, Team, CSV)..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-stone-500 outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {commandActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={act.action}
                  className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left text-xs hover:bg-white/[0.08] transition"
                >
                  <span className="font-bold text-stone-100">{act.label}</span>
                  <span className="text-[11px] text-stone-400">{act.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= APPLY DISCOUNT MODAL ================= */}
      {discountTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleApplyDiscount}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-stone-950 p-6 space-y-4 text-white shadow-2xl"
          >
            <h3 className="font-bold text-base">
              Apply Discount • Table {discountTarget.table?.number}
            </h3>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-400">Amount (₹)</label>
              <input
                type="number"
                min={0}
                step="1"
                required
                value={discountAmt}
                onChange={(e) => setDiscountAmt(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-white outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-400">Reason</label>
              <input
                type="text"
                required
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-white outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className="flex-1 rounded-xl border border-white/15 py-2.5 text-xs font-bold text-stone-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-amber-200 py-2.5 text-xs font-bold text-stone-950"
              >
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
        <div className="min-h-screen bg-[#070606] flex flex-col items-center justify-center gap-3 text-stone-300">
          <Sparkles className="h-6 w-6 animate-pulse text-amber-400" />
          <p className="text-xs font-semibold tracking-widest uppercase text-stone-400">
            Loading Owner Executive Suite…
          </p>
        </div>
      }
    >
      <OwnerDashboardInner />
    </Suspense>
  );
}
