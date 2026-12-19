"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChefHat,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { RestaurantInfo } from "@/lib/types";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface KdsSecurityTabProps {
  token: string;
  restaurant: RestaurantInfo;
  onReload: () => Promise<void>;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

export function KdsSecurityTab({
  token,
  restaurant,
  onReload,
  mode = "dark",
  theme,
}: KdsSecurityTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [enabled, setEnabled] = useState(Boolean(restaurant.kdsLockEnabled));
  const [hasPasscode, setHasPasscode] = useState(Boolean(restaurant.hasKdsPasscode));
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    setEnabled(Boolean(restaurant.kdsLockEnabled));
    setHasPasscode(Boolean(restaurant.hasKdsPasscode));
  }, [restaurant.kdsLockEnabled, restaurant.hasKdsPasscode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSavedMsg("");

    const trimmed = passcode.trim();
    const trimmedConfirm = confirmPasscode.trim();

    if (trimmed.length > 0 && trimmed.length < 4) {
      setErrorMsg("KDS PIN or password must be at least 4 characters.");
      return;
    }

    if (trimmed.length > 0 && trimmed !== trimmedConfirm) {
      setErrorMsg("PIN / password confirmation does not match.");
      return;
    }

    if (enabled && !trimmed && !hasPasscode) {
      setErrorMsg("Please enter a KDS PIN or password (min 4 characters) before enabling lock.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        kdsLockEnabled: boolean;
        hasKdsPasscode: boolean;
      }>("/api/manager/kds/security", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          enabled,
          passcode: trimmed,
        }),
      });
      setHasPasscode(res.hasKdsPasscode);
      setPasscode("");
      setConfirmPasscode("");
      await onReload();
      setSavedMsg(
        res.kdsLockEnabled
          ? "KDS PIN / Password lock enabled! Kitchen Display now requires verification."
          : "KDS lock disabled. Kitchen Display is now open to logged-in staff."
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save KDS lock settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div
        className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 backdrop-blur-xl ${
          enabled
            ? isLight
              ? "border-emerald-300 bg-emerald-50/90"
              : "border-emerald-400/35 bg-emerald-500/[0.10]"
            : s.tile
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
              enabled
                ? isLight
                  ? "border-emerald-300 bg-emerald-600 text-white"
                  : "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                : isLight
                  ? "border-slate-200 bg-slate-100 text-slate-600"
                  : "border-white/15 bg-white/[0.08] text-slate-300"
            }`}
          >
            {enabled ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-lg font-extrabold ${s.headingText}`}>
                Kitchen Display (KDS) PIN / Password Lock
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  enabled
                    ? isLight
                      ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                      : "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                    : t.badgeCls
                }`}
              >
                {enabled ? "LOCKED • PIN REQUIRED" : "OPEN ACCESS"}
              </span>
            </div>
            <p className={`text-xs mt-1 ${s.mutedText}`}>
              Prevents unauthorized staff or outsiders from opening{" "}
              <span className="font-mono">/kds</span> or reading live kitchen tickets without
              entering the KDS PIN or password.
            </p>
          </div>
        </div>

        {/* Toggle Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled((prev) => !prev);
            setSavedMsg("");
            setErrorMsg("");
          }}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-3 self-start sm:self-center rounded-xl border px-3.5 py-2.5 transition ${s.ghostBtn}`}
        >
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              enabled ? "bg-emerald-500" : isLight ? "bg-slate-300" : "bg-white/20"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                enabled ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </span>
          <span className={`text-xs font-extrabold ${s.headingText}`}>
            {enabled ? "KDS Lock On" : "Enable KDS Lock"}
          </span>
        </button>
      </div>

      {/* Configuration Form */}
      <form onSubmit={handleSave} className={`${s.tile} p-5 sm:p-6 space-y-5`}>
        {errorMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              isLight
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-rose-400/35 bg-rose-500/15 text-rose-200"
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {savedMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              isLight
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={`text-sm font-extrabold flex items-center gap-2 ${s.headingText}`}>
              <KeyRound className="h-4 w-4" style={{ color: t.accentHex }} />
              <span>Set or Update KDS PIN / Password</span>
            </h3>
            <p className={`text-xs mt-0.5 ${s.mutedText}`}>
              {hasPasscode
                ? "A KDS PIN/password is currently saved (encrypted). Enter a new one below to change it, or leave blank to keep the current code."
                : "Choose a numeric PIN (e.g., 4821) or alphanumeric password (4–64 characters)."}
            </p>
          </div>
          {hasPasscode && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                isLight
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              PIN / Password Configured
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${s.mutedText}`}
            >
              {hasPasscode ? "New KDS PIN or Password" : "KDS PIN or Password"}
            </label>
            <div className="relative">
              <input
                type={showPasscode ? "text" : "password"}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                minLength={passcode.trim().length > 0 ? 4 : undefined}
                maxLength={64}
                autoComplete="new-password"
                placeholder={
                  hasPasscode
                    ? "Leave blank to keep existing PIN/password"
                    : "Enter PIN (e.g. 4821) or password"
                }
                className={`${s.input} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 ${s.mutedText}`}
                title={showPasscode ? "Hide" : "Show"}
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${s.mutedText}`}
            >
              Confirm PIN or Password
            </label>
            <input
              type={showPasscode ? "text" : "password"}
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              maxLength={64}
              autoComplete="new-password"
              placeholder="Re-enter PIN or password"
              className={s.input}
            />
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${s.divider}`}
        >
          <Link
            href="/kds"
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold ${s.ghostBtn}`}
          >
            <ChefHat className="h-4 w-4" style={{ color: t.accentHex }} />
            <span>Open Kitchen Display (/kds)</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>

          <button
            type="submit"
            disabled={saving}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold disabled:opacity-60 transition ${t.ctaCls}`}
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : "Save KDS Lock Settings"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
