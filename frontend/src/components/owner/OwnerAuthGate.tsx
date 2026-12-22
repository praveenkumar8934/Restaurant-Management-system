"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createAuthClient } from "@neon/auth";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { safeJsonParse } from "@/lib/format";
import { StaffUser } from "@/lib/types";

interface SetupStatusResponse {
  needsSetup: boolean;
  googleAuthEnabled?: boolean;
  neonAuthBaseUrl?: string | null;
}

type ExecutivePreviewKey = "revenue" | "approvals" | "security";

const EXECUTIVE_PREVIEWS: Record<
  ExecutivePreviewKey,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    eyebrow: string;
    title: string;
    subtitle: string;
    metrics: Array<{ k: string; v: string; tone: string }>;
    bars: number[];
  }
> = {
  revenue: {
    label: "Revenue AI",
    icon: TrendingUp,
    eyebrow: "Real-Time Financial Telemetry",
    title: "Live GST & Settlement Pulse",
    subtitle: "Track table turn velocity, net sales, and Cashfree / UPI settlements in one suite.",
    metrics: [
      { k: "Settlement Sync", v: "Instant", tone: "text-emerald-300" },
      { k: "GST Breakdown", v: "CGST + SGST", tone: "text-amber-200" },
      { k: "CSV Ledger", v: "1-Click Export", tone: "text-sky-300" },
    ],
    bars: [38, 54, 49, 72, 68, 86, 94],
  },
  approvals: {
    label: "Governance",
    icon: Users,
    eyebrow: "Zero-Trust Team Access",
    title: "Manager Request Gatekeeper",
    subtitle: "Approve or revoke Google Manager signups, assign dining roles, and audit activity logs.",
    metrics: [
      { k: "Google Signups", v: "Owner-Gated", tone: "text-amber-200" },
      { k: "RBAC Matrix", v: "5 Staff Roles", tone: "text-emerald-300" },
      { k: "Audit Trail", v: "Immutable", tone: "text-orange-300" },
    ],
    bars: [60, 75, 58, 82, 90, 78, 96],
  },
  security: {
    label: "Shield",
    icon: ShieldCheck,
    eyebrow: "Anti-Fraud Perimeter",
    title: "GPS Guard & Signed QR Tokens",
    subtitle: "HMAC-signed table tokens + Haversine geofencing block remote fake orders cleanly.",
    metrics: [
      { k: "GPS Perimeter", v: "20m – 5km", tone: "text-emerald-300" },
      { k: "Token Security", v: "HMAC-SHA256", tone: "text-sky-300" },
      { k: "Session Guard", v: "JWT Verified", tone: "text-amber-200" },
    ],
    bars: [85, 88, 92, 90, 95, 93, 99],
  },
};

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

export function OwnerAuthGate({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: StaffUser) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [googleAuthUrl, setGoogleAuthUrl] = useState<string>(
    process.env.NEXT_PUBLIC_NEON_AUTH_URL || ""
  );

  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [pendingGoogleSetupToken, setPendingGoogleSetupToken] = useState("");
  const [googleUserLabel, setGoogleUserLabel] = useState("");

  // Interactive visual states (cursor spotlight, 3D glass tilt, live preview tabs)
  const [previewTab, setPreviewTab] = useState<ExecutivePreviewKey>("revenue");
  const [spotlight, setSpotlight] = useState({ x: 50, y: 40 });
  const [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0 });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleAuthSuccess = useCallback(
    (token: string, user: StaffUser) => {
      localStorage.setItem("naveen_staff_token", token);
      localStorage.setItem("naveen_staff_user", JSON.stringify(user));

      if (window.location.search) {
        window.history.replaceState(null, "", "/owner");
      }

      if (user.role === "OWNER") {
        onAuthenticated(token, user);
      } else if (user.role === "KITCHEN") {
        router.push("/kds");
      } else {
        router.push("/manager");
      }
    },
    [onAuthenticated, router]
  );

  const completeGoogleBackendExchange = useCallback(
    async (neonToken: string, mode: "login" | "setup", restName?: string) => {
      setLoading(true);
      setError("");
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
          setError(
            res.message ||
              "This Google account is a pending Manager request, not an Owner account."
          );
          return;
        }

        if (res.token && res.user) {
          handleAuthSuccess(res.token, res.user);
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
    [handleAuthSuccess]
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
      mode: "login" | "setup";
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

  const startGoogleOAuth = async (mode: "login" | "setup") => {
    if (!googleAuthUrl) {
      setError("Google Auth is not configured on this server.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      sessionStorage.setItem(
        "neon_google_intent",
        JSON.stringify({ mode, restaurantName: restaurantName.trim() || undefined })
      );
      const client = createAuthClient(googleAuthUrl);
      const callbackURL = `${window.location.origin}/owner?googleCallback=1`;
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
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      handleAuthSuccess(res.token, res.user);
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
      handleAuthSuccess(res.token, res.user);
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

  const activePreview = EXECUTIVE_PREVIEWS[previewTab];

  const inputCls =
    "w-full rounded-xl border border-white/15 bg-white/[0.045] py-2.5 pr-4 pl-10 text-sm text-white placeholder:text-stone-500 outline-none transition-all duration-300 focus:border-amber-300/80 focus:bg-white/[0.08] focus:ring-2 focus:ring-amber-400/20 focus:shadow-[0_0_24px_rgba(251,191,36,0.14)]";

  return (
    <div
      onMouseMove={handlePageMouseMove}
      className="relative min-h-screen overflow-hidden bg-[#050506] text-stone-100 flex items-center justify-center p-4 sm:p-6"
    >
      {/* Interactive Cursor Spotlight + Architectural Grid + Drifting Auroras */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(560px circle at ${spotlight.x}% ${spotlight.y}%, rgba(251, 191, 36, 0.12), transparent 65%)`,
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(251,191,36,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,191,36,0.16) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at 50% 45%, black 25%, transparent 78%)",
          }}
        />
        <div className="animate-aurora absolute -top-36 left-1/5 h-[480px] w-[480px] rounded-full bg-amber-500/18 blur-[150px]" />
        <div
          className="animate-aurora absolute -bottom-40 right-1/5 h-[450px] w-[450px] rounded-full bg-orange-600/15 blur-[150px]"
          style={{ animationDelay: "-5s" }}
        />
        <div
          className="animate-aurora absolute top-1/3 left-[-80px] h-[320px] w-[320px] rounded-full bg-emerald-500/10 blur-[130px]"
          style={{ animationDelay: "-9s" }}
        />
      </div>

      <div
        className={`relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch transition-all duration-700 ${
          mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        }`}
      >
        {/* Left Wing: Executive Telemetry & Holographic Crest */}
        <section className="hidden lg:flex lg:col-span-6 relative flex-col justify-between overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-8 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
          {/* Holographic Scanner Beam */}
          <div
            aria-hidden="true"
            className="animate-scan-beam pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-amber-400/[0.07] to-transparent"
          />

          <div className="space-y-6 relative z-10">
            {/* Orbital Crest Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="relative flex h-12 w-12 items-center justify-center">
                  <span className="animate-orbit-slow absolute inset-0 rounded-full border border-dashed border-amber-300/45" />
                  <span className="animate-orbit-reverse absolute inset-1.5 rounded-full border border-orange-400/35" />
                  <span className="animate-float-gentle flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-stone-950 shadow-[0_0_20px_rgba(251,191,36,0.45)]">
                    <Crown className="h-4 w-4" />
                  </span>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    Owner Executive Suite
                  </div>
                  <div className="text-xs font-semibold text-stone-300">
                    Sovereign Hospitality Governance
                  </div>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold text-emerald-300">
                <Activity className="h-3 w-3 animate-pulse" />
                <span>NODE LIVE</span>
              </span>
            </div>

            <div className="space-y-2 animate-fade-slide-up">
              <h2 className="text-3xl font-extrabold tracking-tight text-white leading-tight">
                Executive Command &amp;{" "}
                <span className="bg-gradient-to-r from-amber-200 via-yellow-100 to-orange-300 bg-clip-text text-transparent">
                  Revenue Vault
                </span>
              </h2>
              <p className="text-xs leading-relaxed text-stone-400">
                Full financial oversight, manager approval workflows, GST settlement ledgers, and
                real-time restaurant perimeter controls.
              </p>
            </div>

            {/* Interactive Executive Telemetry Switcher */}
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-white/[0.035] p-1">
                {(Object.keys(EXECUTIVE_PREVIEWS) as ExecutivePreviewKey[]).map((key) => {
                  const item = EXECUTIVE_PREVIEWS[key];
                  const Icon = item.icon;
                  const active = previewTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPreviewTab(key)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold transition-all duration-300 ${
                        active
                          ? "bg-gradient-to-r from-amber-200 to-amber-300 text-stone-950 shadow-[0_4px_16px_rgba(251,191,36,0.3)] scale-[1.01]"
                          : "text-stone-400 hover:text-white hover:bg-white/[0.05]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Animated Cross-Fade Preview Panel */}
              <div
                key={previewTab}
                className="animate-fade-slide-up rounded-2xl border border-amber-300/20 bg-gradient-to-br from-white/[0.06] to-white/[0.02] p-5 space-y-4 shadow-inner"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                      {activePreview.eyebrow}
                    </div>
                    <h3 className="mt-1 text-base font-extrabold text-white">
                      {activePreview.title}
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-stone-400">
                      {activePreview.subtitle}
                    </p>
                  </div>
                </div>

                {/* Animated Sparkline Bars */}
                <div className="flex items-end gap-1.5 h-14 px-1 pt-2 border-t border-white/10">
                  {activePreview.bars.map((pct, i) => (
                    <div
                      key={`${previewTab}-${i}`}
                      className="flex-1 rounded-t-md bg-gradient-to-t from-orange-500/40 via-amber-400/75 to-amber-200 transition-all duration-500 hover:brightness-125"
                      style={{
                        height: `${pct}%`,
                        animationDelay: `${i * 60}ms`,
                      }}
                    />
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  {activePreview.metrics.map((m) => (
                    <div
                      key={m.k}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2"
                    >
                      <div className="text-[10px] text-stone-400 truncate">{m.k}</div>
                      <div className={`text-xs font-extrabold mt-0.5 ${m.tone}`}>{m.v}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 pt-5 border-t border-white/10 flex items-center justify-between text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-semibold text-stone-400 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
            <div className="flex items-center gap-4">
              <Link
                href="/manager/login"
                className="inline-flex items-center gap-1 font-semibold text-amber-200 hover:text-amber-100 transition"
              >
                <span>Manager Login</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/kds"
                className="inline-flex items-center gap-1 font-semibold text-stone-300 hover:text-white transition"
              >
                <span>Kitchen KDS</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Right Wing: Interactive 3D-Tilt Frosted Glass Auth Vault */}
        <section
          onMouseMove={handleCardMouseMove}
          onMouseLeave={() => setCardTilt({ rx: 0, ry: 0 })}
          style={{
            transform: `perspective(1200px) rotateX(${cardTilt.rx}deg) rotateY(${cardTilt.ry}deg)`,
          }}
          className="lg:col-span-6 relative rounded-3xl border border-amber-200/20 bg-white/[0.05] backdrop-blur-2xl p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.7)] flex flex-col justify-between space-y-6 overflow-hidden transition-transform duration-200 ease-out"
        >
          {/* Metallic Gold Top Edge Specular Highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/90 to-transparent"
          />

          <div className="space-y-5 relative z-10">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.15)]">
                <Crown className="h-3.5 w-3.5 text-amber-300" />
                <span>Owner Executive Vault</span>
              </div>
              <Link
                href="/"
                className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-stone-400 hover:text-white transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Home</span>
              </Link>
            </div>

            <div className="space-y-1.5 animate-fade-slide-up">
              <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-white">
                {needsSetup ? "Initialize Executive Suite" : "Owner Sign In"}
              </h1>
              <p className="text-xs text-stone-400 leading-relaxed">
                {needsSetup
                  ? "Create your restaurant profile and primary Owner account to unlock the Executive Suite."
                  : "Authenticate with your Owner credentials or verified Google account for full telemetry & governance."}
              </p>
            </div>

            {error && (
              <div className="animate-fade-slide-up rounded-2xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs font-semibold text-red-200">
                {error}
              </div>
            )}

            {checkingSetup ? (
              <div className="flex flex-col items-center gap-3 py-12 text-xs text-stone-400">
                <div className="relative flex h-10 w-10 items-center justify-center">
                  <span className="animate-orbit-slow absolute inset-0 rounded-full border-2 border-amber-400/30 border-t-amber-300" />
                  <Sparkles className="h-4 w-4 text-amber-300 animate-pulse" />
                </div>
                <span>Verifying Owner vault clearance…</span>
              </div>
            ) : pendingGoogleSetupToken ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  completeGoogleBackendExchange(pendingGoogleSetupToken, "setup", restaurantName);
                }}
                className="space-y-4 animate-fade-slide-up"
              >
                <div className="rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-xs text-amber-100">
                  Signed in with Google as <strong className="text-white">{googleUserLabel}</strong>.
                  Enter your restaurant name to complete Owner setup:
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Restaurant Name
                  </label>
                  <div className="relative">
                    <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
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
                  className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-amber-300 py-3.5 text-sm font-extrabold text-stone-950 shadow-[0_10px_30px_rgba(251,191,36,0.28)] hover:brightness-105 active:scale-[0.985] disabled:opacity-50 transition-all duration-300"
                >
                  <span
                    aria-hidden="true"
                    className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-white/40 blur-xs"
                  />
                  <span className="relative z-10">
                    {loading ? "Finishing Setup..." : "Complete Owner Setup"}
                  </span>
                  <ArrowRight className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </button>
              </form>
            ) : needsSetup ? (
              <div className="space-y-4 animate-fade-slide-up">
                {googleAuthUrl && (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Restaurant Name
                      </label>
                      <div className="relative">
                        <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                        <input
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
                      className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/[0.08] py-3 text-sm font-bold text-white shadow-sm hover:bg-white/[0.15] hover:border-amber-300/45 active:scale-[0.985] disabled:opacity-50 transition-all duration-300"
                    >
                      <GoogleIcon />
                      <span>
                        {loading ? "Connecting to Google..." : "Sign up with Google as Owner"}
                      </span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-white/10" />
                      <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                        or use email
                      </span>
                      <div className="flex-grow border-t border-white/10" />
                    </div>
                  </>
                )}

                <form onSubmit={handleInitialSetup} className="space-y-3.5">
                  {!googleAuthUrl && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Restaurant Name
                      </label>
                      <div className="relative">
                        <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                        <input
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
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Owner Full Name
                    </label>
                    <div className="relative">
                      <User className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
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
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Owner Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@restaurant.com"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Password (min 6 characters)
                    </label>
                    <div className="relative">
                      <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        type={showPassword ? "text" : "password"}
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
                    className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-amber-300 py-3.5 text-sm font-extrabold text-stone-950 shadow-[0_10px_30px_rgba(251,191,36,0.28)] hover:brightness-105 active:scale-[0.985] disabled:opacity-50 transition-all duration-300"
                  >
                    <span
                      aria-hidden="true"
                      className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-white/40 blur-xs"
                    />
                    <span className="relative z-10">
                      {loading ? "Creating Restaurant..." : "Create Owner Account"}
                    </span>
                    <ArrowRight className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-4 animate-fade-slide-up">
                {googleAuthUrl && (
                  <>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => startGoogleOAuth("login")}
                      className="group flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/[0.08] py-3 text-sm font-bold text-white shadow-sm hover:bg-white/[0.15] hover:border-amber-300/45 active:scale-[0.985] disabled:opacity-50 transition-all duration-300"
                    >
                      <GoogleIcon />
                      <span>{loading ? "Connecting to Google..." : "Continue with Google"}</span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-white/10" />
                      <span className="mx-3 shrink-0 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                        or email login
                      </span>
                      <div className="flex-grow border-t border-white/10" />
                    </div>
                  </>
                )}

                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="owner-email"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                    >
                      Owner Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="owner-email"
                        type="email"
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
                      htmlFor="owner-password"
                      className="block text-[11px] font-bold uppercase tracking-wider text-stone-400"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="owner-password"
                        type={showPassword ? "text" : "password"}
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
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-stone-400 hover:text-stone-200 transition"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="group relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-amber-300 py-3.5 text-sm font-extrabold text-stone-950 shadow-[0_10px_30px_rgba(251,191,36,0.28)] hover:brightness-105 active:scale-[0.985] disabled:opacity-50 transition-all duration-300"
                  >
                    <span
                      aria-hidden="true"
                      className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-white/40 blur-xs"
                    />
                    <span className="relative z-10">
                      {loading ? "Signing In..." : "Sign In to Owner Suite"}
                    </span>
                    <ArrowRight className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="relative z-10 border-t border-white/10 pt-4 flex items-center justify-between text-[11px] text-stone-400">
            <Link href="/manager/login" className="hover:text-amber-200 transition">
              Staff &amp; Manager Login →
            </Link>
            <Link href="/kds" className="hover:text-amber-200 transition">
              Kitchen Display →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
