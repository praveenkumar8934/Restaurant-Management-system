"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, ArrowRight, ChefHat, Store, User, CheckCircle2 } from "lucide-react";
import { createAuthClient } from "@neon/auth";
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

function ManagerLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [googleAuthUrl, setGoogleAuthUrl] = useState<string>(
    process.env.NEXT_PUBLIC_NEON_AUTH_URL || ""
  );
  const [authTab, setAuthTab] = useState<"login" | "signup">("login");

  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");
  const [loading, setLoading] = useState(false);

  // If Google returns during first-time setup before restaurantName was entered
  const [pendingGoogleSetupToken, setPendingGoogleSetupToken] = useState("");
  const [googleUserLabel, setGoogleUserLabel] = useState("");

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
              "Manager signup request submitted. Ask the Restaurant Owner to accept your request in the Owner Dashboard (Team & Audit)."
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

  // Handle Google OAuth callback redirect
  useEffect(() => {
    const isGoogleCallback =
      searchParams.get("googleCallback") === "1" ||
      searchParams.has("neon_auth_session_verifier");
    if (!isGoogleCallback || !googleAuthUrl) return;

    const rawIntent = sessionStorage.getItem("neon_google_intent");
    const intent = rawIntent
      ? (JSON.parse(rawIntent) as { mode: "login" | "signup" | "setup"; restaurantName?: string })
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
      const res = await client.signIn.social({
        provider: "google",
        callbackURL: `${window.location.origin}/manager/login?googleCallback=1`,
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

  return (
    <div className="min-h-screen bg-stone-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl space-y-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-800">
            <ChefHat className="h-3.5 w-3.5" />
            <span>Smart Restaurant Platform</span>
          </div>
          <h1 className="text-2xl font-extrabold text-stone-900 pt-1">
            {needsSetup
              ? "Initial Restaurant Setup"
              : authTab === "signup"
              ? "Manager Sign Up"
              : "Staff & Manager Sign In"}
          </h1>
          <p className="text-xs text-stone-500">
            {needsSetup
              ? "Create your restaurant profile and Owner account to get started."
              : authTab === "signup"
              ? "Request Manager portal access with your Google account."
              : "Access Live Orders, Floor View, Kitchen Display, Menu & Reports"}
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {pendingMessage && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{pendingMessage}</span>
          </div>
        )}

        {checkingSetup ? (
          <div className="py-8 text-center text-xs text-stone-500">Checking workspace status...</div>
        ) : pendingGoogleSetupToken ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              completeGoogleBackendExchange(pendingGoogleSetupToken, "setup", restaurantName);
            }}
            className="space-y-4"
          >
            <div className="rounded-xl bg-stone-50 border border-stone-200 px-3.5 py-2.5 text-xs text-stone-700">
              Signed in with Google as <strong>{googleUserLabel}</strong>. Enter your restaurant
              name to finish Owner setup:
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="google-setup-restaurant"
                className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                  className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-50"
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
                  <label
                    htmlFor="setup-restaurant"
                    className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                      className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startGoogleOAuth("setup")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-stone-300 bg-white py-3 text-sm font-bold text-stone-800 shadow-2xs hover:bg-stone-50 disabled:opacity-50"
                >
                  <GoogleIcon />
                  <span>{loading ? "Connecting to Google..." : "Sign up with Google as Owner"}</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-stone-200" />
                  <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase text-stone-400">
                    or use email
                  </span>
                  <div className="flex-grow border-t border-stone-200" />
                </div>
              </>
            )}

            <form onSubmit={handleInitialSetup} className="space-y-4">
              {!googleAuthUrl && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-restaurant-fallback"
                    className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                      className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="setup-owner"
                  className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                    className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="setup-email"
                  className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                    className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-bold uppercase tracking-wide text-stone-500"
                >
                  Password (min 6 characters)
                </label>
                <div className="relative">
                  <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="setup-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-50"
              >
                <span>{loading ? "Creating Restaurant..." : "Create Owner Account"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Sign In / Manager Sign Up Tabs */}
            {googleAuthUrl && (
              <div className="grid grid-cols-2 rounded-xl bg-stone-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("login");
                    setError("");
                    setPendingMessage("");
                  }}
                  className={`rounded-lg py-2 transition ${
                    authTab === "login"
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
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
                  className={`rounded-lg py-2 transition ${
                    authTab === "signup"
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  Manager Sign Up
                </button>
              </div>
            )}

            {authTab === "signup" ? (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-stone-600 bg-stone-50 rounded-xl border border-stone-200 p-3.5">
                  Sign up with your Google account to request <strong>Manager</strong> access. For
                  security, new accounts stay pending until the Restaurant Owner activates them in{" "}
                  <strong>Staff &amp; Settings</strong>.
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startGoogleOAuth("signup")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-stone-300 bg-white py-3 text-sm font-bold text-stone-800 shadow-2xs hover:bg-stone-50 disabled:opacity-50"
                >
                  <GoogleIcon />
                  <span>{loading ? "Connecting to Google..." : "Sign up with Google"}</span>
                </button>
              </div>
            ) : (
              <>
                {googleAuthUrl && (
                  <>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => startGoogleOAuth("login")}
                      className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-stone-300 bg-white py-3 text-sm font-bold text-stone-800 shadow-2xs hover:bg-stone-50 disabled:opacity-50"
                    >
                      <GoogleIcon />
                      <span>{loading ? "Connecting to Google..." : "Continue with Google"}</span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-stone-200" />
                      <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase text-stone-400">
                        or sign in with email
                      </span>
                      <div className="flex-grow border-t border-stone-200" />
                    </div>
                  </>
                )}

                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="staff-email"
                      className="block text-xs font-bold uppercase tracking-wide text-stone-500"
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
                        className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="staff-password"
                      className="block text-xs font-bold uppercase tracking-wide text-stone-500"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
                      <input
                        id="staff-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-xl border border-stone-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-50"
                  >
                    <span>{loading ? "Signing in..." : "Sign In"}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        <div className="text-center pt-1">
          <Link href="/" className="text-xs font-medium text-stone-400 hover:text-stone-700">
            ← Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ManagerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-stone-950 flex items-center justify-center text-xs text-stone-400">
          Loading sign in...
        </div>
      }
    >
      <ManagerLoginInner />
    </Suspense>
  );
}
