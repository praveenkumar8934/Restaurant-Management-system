"use client";

import React, { useState, useEffect, useCallback } from "react";
import { UserPlus, Save, Check, AlertTriangle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { RestaurantInfo } from "@/lib/types";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  assignedArea: string;
  isActive: boolean;
}

export function StaffSettingsTab({
  token,
  restaurant,
  onReload,
  hideStaffSection = false,
  mode = "dark",
  theme,
}: {
  token: string;
  restaurant: RestaurantInfo;
  onReload: () => Promise<void>;
  hideStaffSection?: boolean;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [form, setForm] = useState({
    name: restaurant.name,
    tagline: restaurant.tagline,
    address: restaurant.address,
    phone: restaurant.phone,
    gstNumber: restaurant.gstNumber,
    fssaiNumber: restaurant.fssaiNumber,
    googlePlaceId: restaurant.googlePlaceId,
    wifiSsid: restaurant.wifiSsid,
    wifiPassword: restaurant.wifiPassword,
    taxRate: String(restaurant.taxRate),
    serviceChargeRate: String(restaurant.serviceChargeRate),
    requireSessionPin: restaurant.requireSessionPin,
    sessionPin: restaurant.sessionPin || "4821",
    cancelWindowSeconds: String(restaurant.cancelWindowSeconds),
  });
  const [savedMsg, setSavedMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // New staff form
  const [sName, setSName] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sPass, setSPass] = useState("");
  const [sRole, setSRole] = useState("WAITER");
  const [sArea, setSArea] = useState("ALL");
  const [staffMsg, setStaffMsg] = useState("");

  useEffect(() => {
    setForm({
      name: restaurant.name,
      tagline: restaurant.tagline,
      address: restaurant.address,
      phone: restaurant.phone,
      gstNumber: restaurant.gstNumber,
      fssaiNumber: restaurant.fssaiNumber,
      googlePlaceId: restaurant.googlePlaceId,
      wifiSsid: restaurant.wifiSsid,
      wifiPassword: restaurant.wifiPassword,
      taxRate: String(restaurant.taxRate),
      serviceChargeRate: String(restaurant.serviceChargeRate),
      requireSessionPin: restaurant.requireSessionPin,
      sessionPin: restaurant.sessionPin || "4821",
      cancelWindowSeconds: String(restaurant.cancelWindowSeconds),
    });
  }, [restaurant]);

  const loadStaff = useCallback(async () => {
    const res = await apiFetch<{ staff: StaffRow[] }>("/api/manager/staff", { token });
    setStaff(res.staff);
  }, [token]);

  useEffect(() => {
    if (hideStaffSection) return;
    loadStaff().catch(() => {});
  }, [loadStaff, hideStaffSection]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg("");
    setSavedMsg("");
    setSavingSettings(true);
    try {
      await apiFetch("/api/manager/settings", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          name: form.name,
          tagline: form.tagline,
          address: form.address,
          phone: form.phone,
          gstNumber: form.gstNumber,
          fssaiNumber: form.fssaiNumber,
          googlePlaceId: form.googlePlaceId,
          wifiSsid: form.wifiSsid,
          wifiPassword: form.wifiPassword,
          taxRate: Number(form.taxRate),
          serviceChargeRate: Number(form.serviceChargeRate),
          requireSessionPin: form.requireSessionPin,
          sessionPin: form.sessionPin,
          cancelWindowSeconds: Number(form.cancelWindowSeconds),
        }),
      });
      setSavedMsg("Restaurant settings saved!");
      setTimeout(() => setSavedMsg(""), 3000);
      await onReload();
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffMsg("");
    await apiFetch("/api/manager/staff", {
      method: "POST",
      token,
      body: JSON.stringify({
        name: sName,
        email: sEmail,
        password: sPass,
        role: sRole,
        assignedArea: sArea,
      }),
    });
    setSName("");
    setSEmail("");
    setSPass("");
    setStaffMsg("Staff member added!");
    await loadStaff();
  };

  const toggleStaffActive = async (u: StaffRow) => {
    await apiFetch(`/api/manager/staff/${u.id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await loadStaff();
  };

  return (
    <div className={hideStaffSection ? "grid grid-cols-1" : "grid grid-cols-1 gap-6 lg:grid-cols-2"}>
      {/* Restaurant Settings */}
      <form onSubmit={handleSaveSettings} className={`${s.tile} p-5 sm:p-6 space-y-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={`text-base font-extrabold ${s.headingText}`}>
              Restaurant, Tax &amp; Security Settings
            </h3>
            <p className={`text-xs mt-0.5 ${s.mutedText}`}>
              Configure brand identity, GST/FSSAI numbers, Wi-Fi guest card &amp; session PIN guard
            </p>
          </div>
          {savedMsg && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                isLight
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              {savedMsg}
            </span>
          )}
        </div>

        {errMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              isLight
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-rose-400/35 bg-rose-500/15 text-rose-200"
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Restaurant Name
            </label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Contact Phone
            </label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              GSTIN Number
            </label>
            <input
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              FSSAI License
            </label>
            <input
              value={form.fssaiNumber}
              onChange={(e) => setForm({ ...form, fssaiNumber: e.target.value })}
              className={s.input}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Google Place ID
            </label>
            <input
              value={form.googlePlaceId}
              onChange={(e) => setForm({ ...form, googlePlaceId: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Guest Wi-Fi SSID
            </label>
            <input
              value={form.wifiSsid}
              onChange={(e) => setForm({ ...form, wifiSsid: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Wi-Fi Password
            </label>
            <input
              value={form.wifiPassword}
              onChange={(e) => setForm({ ...form, wifiPassword: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              GST Tax Rate (%)
            </label>
            <input
              type="number"
              step="0.5"
              value={form.taxRate}
              onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Service Charge (%)
            </label>
            <input
              type="number"
              step="0.5"
              value={form.serviceChargeRate}
              onChange={(e) => setForm({ ...form, serviceChargeRate: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Cancel Window (Seconds)
            </label>
            <input
              type="number"
              value={form.cancelWindowSeconds}
              onChange={(e) => setForm({ ...form, cancelWindowSeconds: e.target.value })}
              className={s.input}
            />
          </div>
          <div>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}>
              Table Session PIN
            </label>
            <input
              value={form.sessionPin}
              onChange={(e) => setForm({ ...form, sessionPin: e.target.value })}
              className={s.input}
            />
          </div>
        </div>

        {/* Custom Toggle Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={form.requireSessionPin}
          onClick={() => setForm({ ...form, requireSessionPin: !form.requireSessionPin })}
          className={`flex w-full sm:w-auto items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${s.ghostBtn}`}
        >
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              form.requireSessionPin
                ? "bg-emerald-500"
                : isLight
                  ? "bg-slate-300"
                  : "bg-white/20"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                form.requireSessionPin ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </span>
          <span className={s.bodyText}>
            Require Table Session PIN before placing QR orders (Anti-remote order guard)
          </span>
        </button>

        <div className={`flex justify-end border-t pt-4 ${s.divider}`}>
          <button
            type="submit"
            disabled={savingSettings}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold disabled:opacity-60 transition ${t.ctaCls}`}
          >
            <Save className="h-4 w-4" />
            <span>{savingSettings ? "Saving..." : "Save Settings"}</span>
          </button>
        </div>
      </form>

      {/* Staff & Roles */}
      {!hideStaffSection && (
        <div className={`${s.tile} p-5 space-y-4`}>
          <h3 className={`text-base font-extrabold ${s.headingText}`}>
            Staff &amp; Role-Based Access
          </h3>

          <form
            onSubmit={handleCreateStaff}
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              isLight ? "border-slate-200 bg-slate-50/80" : "border-white/10 bg-black/25"
            }`}
          >
            <div className={`text-xs font-bold ${s.bodyText}`}>Add Staff Member</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Full Name"
                className={s.input}
              />
              <input
                type="email"
                required
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="Email"
                className={s.input}
              />
              <input
                type="password"
                required
                minLength={6}
                value={sPass}
                onChange={(e) => setSPass(e.target.value)}
                placeholder="Password (min 6 chars)"
                className={s.input}
              />
              <select
                value={sRole}
                onChange={(e) => setSRole(e.target.value)}
                className={s.input}
              >
                <option value="WAITER" className={s.option}>
                  WAITER
                </option>
                <option value="KITCHEN" className={s.option}>
                  KITCHEN
                </option>
                <option value="CASHIER" className={s.option}>
                  CASHIER
                </option>
                <option value="MANAGER" className={s.option}>
                  MANAGER
                </option>
                <option value="OWNER" className={s.option}>
                  OWNER
                </option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <input
                value={sArea}
                onChange={(e) => setSArea(e.target.value)}
                placeholder="Zone (ALL / AC / Garden)"
                className={s.input}
              />
              <button
                type="submit"
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold ${t.ctaCls}`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Staff</span>
              </button>
            </div>
            {staffMsg && (
              <div
                className={`text-xs font-semibold ${
                  isLight ? "text-emerald-700" : "text-emerald-300"
                }`}
              >
                {staffMsg}
              </div>
            )}
          </form>

          <div className="space-y-2">
            {staff.map((u) => (
              <div
                key={u.id}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${s.tile}`}
              >
                <div>
                  <div className={`font-bold ${s.headingText}`}>{u.name}</div>
                  <div className={s.mutedText}>
                    {u.email} • Zone: {u.assignedArea}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-1 font-extrabold ${t.badgeCls}`}
                  >
                    {u.role}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStaffActive(u)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      u.isActive
                        ? isLight
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-rose-50 hover:text-rose-700"
                          : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-rose-500/15 hover:text-rose-200"
                        : isLight
                          ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-emerald-50 hover:text-emerald-800"
                          : "border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-emerald-500/15 hover:text-emerald-200"
                    }`}
                  >
                    {u.isActive ? "Active" : "Disabled"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
