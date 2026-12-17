"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, ArrowRight, ChefHat, Store, User } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StaffUser } from "@/lib/types";

export default function ManagerLoginPage() {
  const router = useRouter();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean }>("/api/auth/setup-status")
      .then((res) => setNeedsSetup(Boolean(res.needsSetup)))
      .catch(() => {})
      .finally(() => setCheckingSetup(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("naveen_staff_token", res.token);
      localStorage.setItem("naveen_staff_user", JSON.stringify(res.user));
      if (res.user.role === "KITCHEN") {
        router.push("/kds");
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
      router.push("/manager");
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
            {needsSetup ? "Initial Restaurant Setup" : "Staff & Manager Sign In"}
          </h1>
          <p className="text-xs text-stone-500">
            {needsSetup
              ? "Create your restaurant profile and Owner account to get started."
              : "Access Live Orders, Floor View, Kitchen Display, Menu & Reports"}
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {checkingSetup ? (
          <div className="py-8 text-center text-xs text-stone-500">Checking workspace status...</div>
        ) : needsSetup ? (
          <form onSubmit={handleInitialSetup} className="space-y-4">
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
        ) : (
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
