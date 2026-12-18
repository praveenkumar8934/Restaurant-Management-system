"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createAuthClient } from "@neon/auth";
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Lock,
  Mail,
  Sparkles,
  Store,
  User,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StaffUser } from "@/lib/types";

interface SetupStatusResponse {
  needsSetup: boolean;
  googleAuthEnabled?: boolean;
  neonAuthBaseUrl?: string | null;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [pendingGoogleSetupToken, setPendingGoogleSetupToken] = useState("");
  const [googleUserLabel, setGoogleUserLabel] = useState("");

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
    const intent = rawIntent
      ? (JSON.parse(rawIntent) as { mode: "login" | "setup"; restaurantName?: string })
      : { mode: needsSetup ? ("setup" as const) : ("login" as const) };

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
      const res = await client.signIn.social({
        provider: "google",
        callbackURL: `${window.location.origin}/owner?googleCallback=1`,
      });
      if (res.error) {
        setError(res.error.message || "Could not start Google sign-in");
        setLoading(false);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not launch Google sign-in");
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

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#070606] text-stone-100 flex items-center justify-center p-4">
      {/* Ambient Obsidian Aurora */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-36 left-1/4 h-[460px] w-[460px] rounded-full bg-amber-500/14 blur-[140px]" />
        <div className="absolute bottom-0 right-1/4 h-[420px] w-[420px] rounded-full bg-orange-600/12 blur-[140px]" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-7 sm:p-8 shadow-[0_16px_48px_rgba(0,0,0,0.6)] space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              <span>Owner Executive Suite</span>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs font-semibold text-stone-400 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-white pt-1">
            {needsSetup ? "Initial Owner Setup" : "Owner Sign In"}
          </h1>
          <p className="text-xs text-stone-400 leading-relaxed">
            {needsSetup
              ? "Create your restaurant profile and Owner account to unlock the Executive Suite."
              : "Sign in with your Owner account to access revenue telemetry, finance, and governance."}
          </p>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-400/30 bg-red-500/15 px-4 py-3 text-xs font-semibold text-red-200">
            {error}
          </div>
        )}

        {checkingSetup ? (
          <div className="flex flex-col items-center gap-2 py-8 text-xs text-stone-400">
            <Sparkles className="h-5 w-5 animate-pulse text-amber-400" />
            <span>Checking Owner workspace…</span>
          </div>
        ) : pendingGoogleSetupToken ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              completeGoogleBackendExchange(pendingGoogleSetupToken, "setup", restaurantName);
            }}
            className="space-y-4"
          >
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-stone-200">
              Signed in with Google as <strong>{googleUserLabel}</strong>. Enter your restaurant
              name to complete Owner setup:
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Restaurant Name
              </label>
              <div className="relative">
                <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="Enter your restaurant name"
                  className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-white py-3 text-sm font-bold text-stone-950 shadow-lg hover:brightness-105 disabled:opacity-50"
            >
              <span>{loading ? "Finishing Setup..." : "Complete Owner Setup"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : needsSetup ? (
          <div className="space-y-4">
            {googleAuthUrl && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Restaurant Name
                  </label>
                  <div className="relative">
                    <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="Enter your restaurant name"
                      className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startGoogleOAuth("setup")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-white py-3 text-sm font-bold text-stone-900 shadow-sm hover:bg-stone-100 disabled:opacity-50"
                >
                  <GoogleIcon />
                  <span>{loading ? "Connecting to Google..." : "Sign up with Google as Owner"}</span>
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
                    <Store className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="Enter your restaurant name"
                      className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Owner Full Name
                </label>
                <div className="relative">
                  <User className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Owner Email
                </label>
                <div className="relative">
                  <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@restaurant.com"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Password (min 6 characters)
                </label>
                <div className="relative">
                  <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white outline-none focus:border-amber-300"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-white py-3 text-sm font-bold text-stone-950 shadow-lg hover:brightness-105 disabled:opacity-50"
              >
                <span>{loading ? "Creating Restaurant..." : "Create Owner Account"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            {googleAuthUrl && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startGoogleOAuth("login")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-white py-3 text-sm font-bold text-stone-900 shadow-sm hover:bg-stone-100 disabled:opacity-50"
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

            <form onSubmit={handleLogin} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Owner Email
                </label>
                <div className="relative">
                  <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@restaurant.com"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 pr-3.5 pl-10 text-sm text-white outline-none focus:border-amber-300"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-200 via-amber-100 to-white py-3 text-sm font-bold text-stone-950 shadow-lg hover:brightness-105 disabled:opacity-50"
              >
                <span>{loading ? "Signing In..." : "Sign In to Owner Suite"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        <div className="border-t border-white/10 pt-4 flex items-center justify-between text-[11px] text-stone-400">
          <Link href="/manager/login" className="hover:text-amber-200 transition">
            Staff &amp; Manager Login →
          </Link>
          <Link href="/kds" className="hover:text-amber-200 transition">
            Kitchen Display →
          </Link>
        </div>
      </div>
    </div>
  );
}
