"use client";

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import gsap from "gsap";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChefHat,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  Zap,
} from "lucide-react";
import { createAuthClient } from "@neon/auth";
import { apiFetch } from "@/lib/api";
import { safeJsonParse } from "@/lib/format";
import { StaffUser } from "@/lib/types";

interface SetupStatusResponse {
  needsSetup: boolean;
  googleAuthEnabled?: boolean;
  neonAuthBaseUrl?: string | null;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

const TELEMETRY_NODES = [
  {
    id: "kds",
    icon: Zap,
    title: "Live Order & KDS Matrix",
    subtitle: "WebSocket round routing with KDS PIN guard & prep ETA countdowns",
    badge: "REAL-TIME",
    tone: "text-amber-300 border-amber-400/25 bg-amber-400/10",
    bars: [42, 68, 54, 84, 72, 95, 88],
    metricLabel: "Socket Latency",
    metricValue: "< 18ms",
  },
  {
    id: "gps",
    icon: MapPin,
    title: "GPS Geofence Shield",
    subtitle: "Anti-fake-order perimeter verification for table QR scans",
    badge: "PROTECTED",
    tone: "text-emerald-300 border-emerald-400/25 bg-emerald-400/10",
    bars: [65, 74, 80, 92, 86, 98, 94],
    metricLabel: "Range Guard",
    metricValue: "100m Active",
  },
  {
    id: "qr",
    icon: QrCode,
    title: "QR Floor & WhatsApp Bills",
    subtitle: "Signed table tokens, cash ledger & automated GST dispatch",
    badge: "ENCRYPTED",
    tone: "text-sky-300 border-sky-400/25 bg-sky-400/10",
    bars: [48, 60, 76, 70, 88, 92, 97],
    metricLabel: "Token Auth",
    metricValue: "HMAC-SHA256",
  },
];

function ManagerLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [googleAuthUrl, setGoogleAuthUrl] = useState<string>(
    process.env.NEXT_PUBLIC_NEON_AUTH_URL || ""
  );
  const [authTab, setAuthTab] = useState<"login" | "signup">("login");
  const [activeNodeIdx, setActiveNodeIdx] = useState(0);
  const [autoCyclePaused, setAutoCyclePaused] = useState(false);

  // Cursor spotlight & 3D perspective card tilt
  const [spotlight, setSpotlight] = useState({ x: 50, y: 40 });
  const [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0 });

  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const [pendingGoogleSetupToken, setPendingGoogleSetupToken] = useState("");
  const [googleUserLabel, setGoogleUserLabel] = useState("");

  // GSAP staggered entrance animation on mount
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !rootRef.current
    ) {
      return;
    }
    const ctx = gsap.context(() => {
      gsap.from(".mgr-stagger", {
        y: 22,
        opacity: 0,
        duration: 0.68,
        stagger: 0.075,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  // Gentle auto-cycle across telemetry nodes unless hovered/selected
  useEffect(() => {
    if (autoCyclePaused) return;
    const id = setInterval(() => {
      setActiveNodeIdx((prev) => (prev + 1) % TELEMETRY_NODES.length);
    }, 4500);
    return () => clearInterval(id);
  }, [autoCyclePaused]);

  const completeGoogleBackendExchange = useCallback(
    async (neonToken: string, mode: "login" | "signup" | "setup", restName?: string) => {
      setLoading(true);
      setError("");
      setPendingMessage("");
      try {
        const res = await apiFetch<{
          token?: string;
          user?: StaffUser;
          pendingApproval?: boolean;
          message?: string;
        }>("/api/auth/google", {
          method: "POST",
          body: JSON.stringify({
            neonToken,
            mode,
            restaurantName: restName?.trim() || undefined,
          }),
        });

        if (res.pendingApproval) {
          setPendingMessage(
            res.message ||
              "Manager signup request submitted. Ask the Restaurant Owner to approve it in the Owner Suite (Access Approvals)."
          );
          return;
        }

        if (res.token && res.user) {
          localStorage.setItem("naveen_staff_token", res.token);
          localStorage.setItem("naveen_staff_user", JSON.stringify(res.user));
          if (res.user.role === "KITCHEN") {
            router.push("/kds");
          } else if (res.user.role === "OWNER") {
            router.push("/owner");
          } else {
            router.push("/manager");
          }
        }
      } catch (err: unknown) {
        const apiErr = err as Error & {
          data?: { needsRestaurantName?: boolean; email?: string; name?: string };
        };
        if (apiErr.data?.needsRestaurantName) {
          setPendingGoogleSetupToken(neonToken);
          setGoogleUserLabel(`${apiErr.data.name || ""} (${apiErr.data.email || ""})`);
          setError("");
        } else {
          setError(err instanceof Error ? err.message : "Google authentication failed");
        }
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    apiFetch<SetupStatusResponse>("/api/auth/setup-status")
      .then((res) => {
        setNeedsSetup(Boolean(res.needsSetup));
        if (res.neonAuthBaseUrl) {
          setGoogleAuthUrl(res.neonAuthBaseUrl);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSetup(false));
  }, []);

  useEffect(() => {
    const isGoogleCallback =
      searchParams.get("googleCallback") === "1" ||
      searchParams.has("neon_auth_session_verifier");
    if (!isGoogleCallback || !googleAuthUrl) return;

    const rawIntent = sessionStorage.getItem("neon_google_intent");
    const fallbackIntent = { mode: needsSetup ? ("setup" as const) : ("login" as const) };
    const intent = safeJsonParse<{
      mode: "login" | "signup" | "setup";
      restaurantName?: string;
    }>(rawIntent, fallbackIntent);

    const client = createAuthClient(googleAuthUrl);
    setLoading(true);
    (async () => {
      try {
        await client.getSession();
        const tokenRes = await client.token();
        const jwt = tokenRes.data?.token;
        if (!jwt) {
          setError("Google sign-in did not return a session token. Please try again.");
          setLoading(false);
          return;
        }
        sessionStorage.removeItem("neon_google_intent");
        await completeGoogleBackendExchange(jwt, intent.mode, intent.restaurantName);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Could not complete Google sign-in");
        setLoading(false);
      }
    })();
  }, [searchParams, googleAuthUrl, needsSetup, completeGoogleBackendExchange]);

  const startGoogleOAuth = async (mode: "login" | "signup" | "setup") => {
    if (!googleAuthUrl) {
      setError("Google Auth is not configured on this server.");
      return;
    }
    setError("");
    setPendingMessage("");
    setLoading(true);
    try {
      sessionStorage.setItem(
        "neon_google_intent",
        JSON.stringify({ mode, restaurantName: restaurantName.trim() || undefined })
      );
      const client = createAuthClient(googleAuthUrl);
      const callbackURL = `${window.location.origin}/manager/login?googleCallback=1`;
      const res = await client.signIn.social({ provider: "google", callbackURL }).catch(async () => {
        await new Promise((r) => setTimeout(r, 900));
        return client.signIn.social({ provider: "google", callbackURL });
      });
      if (res.error) {
        setError(res.error.message || "Could not start Google sign-in");
        setLoading(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg.toLowerCase().includes("failed to fetch")
          ? "Could not reach Neon Google Auth service. Check your internet/VPN/ad-blocker or retry in a few seconds."
          : msg || "Could not launch Google sign-in"
      );
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setPendingMessage("");
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("naveen_staff_token", res.token);
      localStorage.setItem("naveen_staff_user", JSON.stringify(res.user));
      if (res.user.role === "KITCHEN") {
        router.push("/kds");
      } else if (res.user.role === "OWNER") {
        router.push("/owner");
      } else {
        router.push("/manager");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>("/api/auth/setup", {
        method: "POST",
        body: JSON.stringify({ restaurantName, ownerName, email, password }),
      });
      localStorage.setItem("naveen_staff_token", res.token);
      localStorage.setItem("naveen_staff_user", JSON.stringify(res.user));
      router.push("/owner");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Setup failed");
    } finally {
      setLoading(false);
    }
  };

  const handlePageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    setSpotlight({ x: xPct, y: yPct });
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setCardTilt({ rx: -ny * 4.5, ry: nx * 4.5 });
  };

  const activeNode = TELEMETRY_NODES[activeNodeIdx];

  const inputCls =
    "w-full rounded-xl border border-white/15 bg-white/[0.045] py-2.5 pr-4 pl-10 text-sm text-white placeholder:text-stone-500 outline-none transition-all duration-300 focus:border-amber-400/80 focus:bg-white/[0.08] focus:ring-2 focus:ring-amber-400/20 focus:shadow-[0_0_24px_rgba(251,146,60,0.16)]";

  return (
    <div
      ref={rootRef}
      onMouseMove={handlePageMouseMove}
      className="relative min-h-screen overflow-hidden bg-[#060607] text-stone-100 flex items-center justify-center p-4 sm:p-6"
    >
      {/* Interactive Cursor Spotlight + Cyber-Architectural Grid + Drifting Auroras */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(560px circle at ${spotlight.x}% ${spotlight.y}%, rgba(251, 146, 60, 0.14), transparent 65%)`,
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(251,191,36,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,191,36,0.14) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse at 50% 45%, black 30%, transparent 80%)",
          }}
        />
        <div className="animate-aurora absolute -top-36 -left-24 h-[460px] w-[460px] rounded-full bg-orange-500/22 blur-[150px]" />
        <div
          className="animate-aurora absolute top-1/3 right-[-120px] h-[440px] w-[440px] rounded-full bg-amber-400/16 blur-[150px]"
          style={{ animationDelay: "-5s" }}
        />
        <div
          className="animate-aurora absolute -bottom-36 left-1/3 h-[380px] w-[380px] rounded-full bg-emerald-500/12 blur-[140px]"
          style={{ animationDelay: "-9s" }}
        />
      </div>

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Futuristic Command Showcase */}
        <section
          onMouseEnter={() => setAutoCyclePaused(true)}
          onMouseLeave={() => setAutoCyclePaused(false)}
          className="mgr-stagger hidden lg:flex lg:col-span-6 flex-col justify-between rounded-3xl border border-white/12 bg-gradient-to-br from-white/[0.065] via-white/[0.025] to-transparent p-8 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.65)] relative overflow-hidden"
        >
          {/* Sweeping Holographic Scan Beam */}
          <div
            aria-hidden="true"
            className="animate-scan-beam pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-amber-400/[0.08] to-transparent"
          />

          <div className="space-y-6 relative z-10">
            {/* Orbital Crest Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="relative flex h-12 w-12 items-center justify-center">
                  <span className="animate-orbit-slow absolute inset-0 rounded-full border border-dashed border-amber-300/45" />
                  <span className="animate-orbit-reverse absolute inset-1.5 rounded-full border border-orange-400/35" />
                  <span className="animate-float-gentle flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-orange-400 to-amber-500 text-stone-950 shadow-[0_0_20px_rgba(251,146,60,0.45)]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    Command Node • Live Sync
                  </div>
                  <div className="text-xs font-semibold text-stone-300">
                    Floor &amp; Kitchen Orchestration
                  </div>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold text-emerald-300">
                <Activity className="h-3 w-3 animate-pulse" />
                <span>TLS + RBAC</span>
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="text-3xl font-extrabold tracking-tight text-white leading-tight">
                Next-Gen{" "}
                <span className="bg-gradient-to-r from-amber-200 via-orange-300 to-amber-400 bg-clip-text text-transparent">
                  Operations Terminal
                </span>
              </h2>
              <p className="text-xs leading-relaxed text-stone-400">
                Authenticate into your restaurant&apos;s real-time floor matrix, GPS order shield,
                kitchen display lock, and automated WhatsApp billing engine.
              </p>
            </div>

            {/* Interactive Telemetry Nodes with Smooth Selection Transition */}
            <div className="space-y-2.5 pt-1">
              {TELEMETRY_NODES.map((node, idx) => {
                const Icon = node.icon;
                const active = idx === activeNodeIdx;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setActiveNodeIdx(idx)}
                    className={`w-full text-left group rounded-2xl border p-3.5 transition-all duration-300 ${
                      active
                        ? "border-amber-300/40 bg-gradient-to-r from-amber-400/[0.12] via-orange-400/[0.06] to-white/[0.03] shadow-[0_12px_32px_-12px_rgba(251,146,60,0.35)] scale-[1.01]"
                        : "border-white/10 bg-white/[0.03] hover:border-amber-300/25 hover:bg-white/[0.055]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-300 ${
                            active
                              ? "border-amber-300/50 bg-amber-400/20 text-amber-200 scale-105"
                              : "border-white/15 bg-white/[0.06] text-amber-300 group-hover:scale-105"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-xs font-bold text-white">{node.title}</div>
                          <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                            {node.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-extrabold tracking-wider ${node.tone}`}
                      >
                        {node.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Animated Live Pulse Readout for Selected Node */}
            <div
              key={activeNode.id}
              className="animate-fade-slide-up rounded-2xl border border-white/10 bg-black/35 px-4 py-3 flex items-center justify-between gap-4"
            >
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  {activeNode.metricLabel}
                </div>
                <div className="text-sm font-black text-amber-200 tabular-nums mt-0.5">
                  {activeNode.metricValue}
                </div>
              </div>
              <div className="flex items-end gap-1.5 h-9 flex-1 max-w-[180px]">
                {activeNode.bars.map((pct, i) => (
                  <div
                    key={`${activeNode.id}-${i}`}
                    className="flex-1 rounded-t bg-gradient-to-t from-orange-500/40 via-amber-400/80 to-amber-200 transition-all duration-500"
                    style={{ height: `${pct}%` }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-white/10 flex items-center justify-between text-xs relative z-10">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-semibold text-stone-400 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
            <div className="flex items-center gap-4">
              <Link
                href="/owner"
                className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 transition"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>Owner Suite</span>
              </Link>
              <Link
                href="/kds"
                className="inline-flex items-center gap-1 font-semibold text-stone-300 hover:text-white transition"
              >
                <span>KDS</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Right 3D Perspective Frosted Glass Auth Deck */}
        <section
          onMouseMove={handleCardMouseMove}
          onMouseLeave={() => setCardTilt({ rx: 0, ry: 0 })}
          style={{
            transform: `perspective(1100px) rotateX(${cardTilt.rx}deg) rotateY(${cardTilt.ry}deg)`,
          }}
          className="mgr-stagger lg:col-span-6 relative rounded-3xl border border-white/15 bg-white/[0.045] p-6 sm:p-8 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.65)] flex flex-col justify-between space-y-6 overflow-hidden transition-transform duration-300 ease-out"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400/85 to-transparent"
          />

          <div className="space-y-6">
            {/* Mobile Top Nav + Badge */}
            <div className="mgr-stagger flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-orange-400/30 bg-orange-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-200">
                <ChefHat className="h-3.5 w-3.5 text-amber-300" />
                <span>Manager Command Access</span>
              </div>
              <Link
                href="/"
                className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-stone-400 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Home
              </Link>
            </div>

            <div key={`${needsSetup}-${authTab}-head`} className="animate-fade-slide-up space-y-1.5">
              <h1 className="text-2xl sm:text-[1.7rem] font-extrabold tracking-tight text-white">
                {needsSetup
                  ? "Initialize Restaurant Node"
                  : authTab === "signup"
                  ? "Request Manager Clearance"
                  : "Sign In to Operations"}
              </h1>
              <p className="text-xs leading-relaxed text-stone-400">
                {needsSetup
                  ? "Create your restaurant profile and primary Owner account."
                  : authTab === "signup"
                  ? "Authenticate with Google to submit a Manager access request to your Owner."
                  : "Enter staff credentials or use verified Google Sign-In to open the command suite."}
              </p>
            </div>

            {error && (
              <div className="animate-fade-slide-up rounded-2xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs font-semibold text-red-200">
                {error}
              </div>
            )}

            {pendingMessage && (
              <div className="animate-fade-slide-up rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                <span>{pendingMessage}</span>
              </div>
            )}

            {checkingSetup ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-stone-400">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-300" />
                <span>Syncing workspace security status…</span>
              </div>
            ) : pendingGoogleSetupToken ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  completeGoogleBackendExchange(pendingGoogleSetupToken, "setup", restaurantName);
                }}
                className="animate-fade-slide-up space-y-4"
              >
                <div className="rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-xs text-amber-100">
                  Verified Google account: <strong className="text-white">{googleUserLabel}</strong>.
                  Name your restaurant to complete Owner initialization:
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="google-setup-restaurant"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                  >
                    Restaurant Name
                  </label>
                  <div className="relative">
                    <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      id="google-setup-restaurant"
                      type="text"
                      required
                      minLength={2}
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="Enter your restaurant name"
                      className={inputCls}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-orange-300 to-amber-400 py-3 text-sm font-extrabold text-stone-950 shadow-[0_8px_24px_rgba(245,158,11,0.28)] hover:brightness-105 disabled:opacity-50 transition-all"
                >
                  <span
                    aria-hidden="true"
                    className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  />
                  <span className="relative">
                    {loading ? "Finishing Setup..." : "Complete Owner Setup"}
                  </span>
                  <ArrowRight className="relative h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </form>
            ) : needsSetup ? (
              <div className="animate-fade-slide-up space-y-4">
                {googleAuthUrl && (
                  <>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-restaurant"
                        className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                      >
                        Restaurant Name
                      </label>
                      <div className="relative">
                        <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                        <input
                          id="setup-restaurant"
                          name="restaurantName"
                          type="text"
                          required
                          minLength={2}
                          value={restaurantName}
                          onChange={(e) => setRestaurantName(e.target.value)}
                          placeholder="Enter your restaurant name"
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => startGoogleOAuth("setup")}
                      className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/[0.08] py-3 text-sm font-bold text-white hover:bg-white/[0.14] hover:border-amber-300/40 disabled:opacity-50 transition-all duration-300 hover:scale-[1.01]"
                    >
                      <GoogleIcon />
                      <span>
                        {loading ? "Connecting to Google..." : "Sign up with Google as Owner"}
                      </span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-white/10" />
                      <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                        or initialize via email
                      </span>
                      <div className="flex-grow border-t border-white/10" />
                    </div>
                  </>
                )}

                <form onSubmit={handleInitialSetup} className="space-y-3.5">
                  {!googleAuthUrl && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-restaurant-fallback"
                        className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                      >
                        Restaurant Name
                      </label>
                      <div className="relative">
                        <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                        <input
                          id="setup-restaurant-fallback"
                          name="restaurantName"
                          type="text"
                          required
                          minLength={2}
                          value={restaurantName}
                          onChange={(e) => setRestaurantName(e.target.value)}
                          placeholder="Enter your restaurant name"
                          className={inputCls}
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-owner"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                    >
                      Owner Full Name
                    </label>
                    <div className="relative">
                      <User className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="setup-owner"
                        name="ownerName"
                        type="text"
                        required
                        minLength={2}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Your full name"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-email"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                    >
                      Owner Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="setup-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@restaurant.com"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-password"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                    >
                      Password (min 6 characters)
                    </label>
                    <div className="relative">
                      <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="setup-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-orange-300 to-amber-400 py-3 text-sm font-extrabold text-stone-950 shadow-[0_8px_24px_rgba(245,158,11,0.28)] hover:brightness-105 disabled:opacity-50 transition-all"
                  >
                    <span
                      aria-hidden="true"
                      className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                    />
                    <span className="relative">
                      {loading ? "Creating Restaurant..." : "Create Owner Account"}
                    </span>
                    <ArrowRight className="relative h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-4">
                {googleAuthUrl && (
                  <div className="relative grid grid-cols-2 rounded-2xl border border-white/10 bg-white/[0.04] p-1 text-xs font-bold overflow-hidden">
                    {/* Smooth Sliding Active Tab Pill */}
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-gradient-to-r from-amber-200 to-orange-300 shadow-[0_4px_16px_rgba(251,146,60,0.3)] transition-transform duration-300 ease-out ${
                        authTab === "signup" ? "translate-x-full" : "translate-x-0"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("login");
                        setError("");
                        setPendingMessage("");
                      }}
                      className={`relative z-10 rounded-xl py-2.5 transition-colors duration-300 ${
                        authTab === "login"
                          ? "text-stone-950"
                          : "text-stone-400 hover:text-white"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("signup");
                        setError("");
                        setPendingMessage("");
                      }}
                      className={`relative z-10 rounded-xl py-2.5 transition-colors duration-300 ${
                        authTab === "signup"
                          ? "text-stone-950"
                          : "text-stone-400 hover:text-white"
                      }`}
                    >
                      Manager Sign Up
                    </button>
                  </div>
                )}

                {authTab === "signup" ? (
                  <div key="signup-panel" className="animate-fade-slide-up space-y-4">
                    <div className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.06] p-4 text-xs leading-relaxed text-stone-300 flex items-start gap-3">
                      <ShieldCheck className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                      <div>
                        Sign up with Google to request{" "}
                        <strong className="text-white">Manager</strong> clearance. New requests
                        remain pending until the Restaurant Owner approves access in{" "}
                        <strong className="text-amber-200">
                          Owner Suite → Access Approvals
                        </strong>
                        .
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => startGoogleOAuth("signup")}
                      className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/[0.08] py-3.5 text-sm font-bold text-white hover:bg-white/[0.14] hover:border-amber-300/45 disabled:opacity-50 transition-all duration-300 hover:scale-[1.01]"
                    >
                      <GoogleIcon />
                      <span>{loading ? "Connecting to Google..." : "Sign up with Google"}</span>
                    </button>
                  </div>
                ) : (
                  <div key="login-panel" className="animate-fade-slide-up space-y-4">
                    {googleAuthUrl && (
                      <>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => startGoogleOAuth("login")}
                          className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/[0.08] py-3 text-sm font-bold text-white hover:bg-white/[0.14] hover:border-amber-300/45 disabled:opacity-50 transition-all duration-300 hover:scale-[1.01]"
                        >
                          <GoogleIcon />
                          <span>
                            {loading ? "Connecting to Google..." : "Continue with Google"}
                          </span>
                        </button>

                        <div className="relative flex items-center py-1">
                          <div className="flex-grow border-t border-white/10" />
                          <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                            or staff credentials
                          </span>
                          <div className="flex-grow border-t border-white/10" />
                        </div>
                      </>
                    )}

                    <form onSubmit={handleLogin} className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="staff-email"
                          className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                        >
                          Staff Email
                        </label>
                        <div className="relative">
                          <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                          <input
                            id="staff-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@restaurant.com"
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="staff-password"
                          className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                          <input
                            id="staff-password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className={`${inputCls} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((s) => !s)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="absolute top-1/2 right-3 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-orange-300 to-amber-400 py-3.5 text-sm font-extrabold text-stone-950 shadow-[0_8px_28px_rgba(245,158,11,0.28)] hover:brightness-105 hover:scale-[1.01] disabled:opacity-50 transition-all duration-300"
                      >
                        <span
                          aria-hidden="true"
                          className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                        />
                        <span className="relative">
                          {loading ? "Authenticating..." : "Launch Manager Portal"}
                        </span>
                        <ArrowRight className="relative h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              JWT Session Protected
            </span>
            <div className="flex items-center gap-3">
              <Link href="/owner" className="text-amber-200 hover:text-amber-100 font-semibold transition">
                Owner Login →
              </Link>
              <Link href="/kds" className="text-stone-300 hover:text-white font-semibold transition">
                Kitchen KDS →
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function ManagerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060607] flex items-center justify-center text-xs text-stone-400">
          Initializing Command Access…
        </div>
      }
    >
      <ManagerLoginInner />
    </Suspense>
  );
}
