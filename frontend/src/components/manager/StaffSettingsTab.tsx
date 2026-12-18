"use client";

import React, { useState, useEffect, useCallback } from "react";
import { UserPlus, Save, Check } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { RestaurantInfo } from "@/lib/types";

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
}: {
  token: string;
  restaurant: RestaurantInfo;
  onReload: () => Promise<void>;
  hideStaffSection?: boolean;
}) {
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

  // New staff form
  const [sName, setSName] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sPass, setSPass] = useState("");
  const [sRole, setSRole] = useState("WAITER");
  const [sArea, setSArea] = useState("ALL");
  const [staffMsg, setStaffMsg] = useState("");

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
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-stone-900">
            Restaurant, Tax &amp; Security Settings
          </h3>
          {savedMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              {savedMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">Restaurant Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">Contact Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">GSTIN Number</label>
            <input
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">FSSAI License</label>
            <input
              value={form.fssaiNumber}
              onChange={(e) => setForm({ ...form, fssaiNumber: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-stone-500 mb-1">Google Place ID</label>
            <input
              value={form.googlePlaceId}
              onChange={(e) => setForm({ ...form, googlePlaceId: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">Guest Wi-Fi SSID</label>
            <input
              value={form.wifiSsid}
              onChange={(e) => setForm({ ...form, wifiSsid: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">Wi-Fi Password</label>
            <input
              value={form.wifiPassword}
              onChange={(e) => setForm({ ...form, wifiPassword: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">GST Tax Rate (%)</label>
            <input
              type="number"
              step="0.5"
              value={form.taxRate}
              onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">
              Service Charge (%)
            </label>
            <input
              type="number"
              step="0.5"
              value={form.serviceChargeRate}
              onChange={(e) => setForm({ ...form, serviceChargeRate: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">
              Cancel Window (Seconds)
            </label>
            <input
              type="number"
              value={form.cancelWindowSeconds}
              onChange={(e) => setForm({ ...form, cancelWindowSeconds: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-500 mb-1">
              Table Session PIN
            </label>
            <input
              value={form.sessionPin}
              onChange={(e) => setForm({ ...form, sessionPin: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
          <input
            type="checkbox"
            checked={form.requireSessionPin}
            onChange={(e) => setForm({ ...form, requireSessionPin: e.target.checked })}
            className="h-4 w-4 accent-orange-700"
          />
          <span>Require Table Session PIN before placing QR orders (Anti-remote order guard)</span>
        </label>

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-stone-800"
        >
          <Save className="h-4 w-4" />
          <span>Save Settings</span>
        </button>
      </form>

      {/* Staff & Roles */}
      {!hideStaffSection && (
      <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <h3 className="text-base font-extrabold text-stone-900">Staff &amp; Role-Based Access</h3>

        <form onSubmit={handleCreateStaff} className="rounded-xl bg-stone-50 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-stone-700">Add Staff Member</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              placeholder="Full Name"
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={sEmail}
              onChange={(e) => setSEmail(e.target.value)}
              placeholder="Email"
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
            />
            <input
              type="password"
              required
              minLength={6}
              value={sPass}
              onChange={(e) => setSPass(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
            />
            <select
              value={sRole}
              onChange={(e) => setSRole(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
            >
              <option value="WAITER">WAITER</option>
              <option value="KITCHEN">KITCHEN</option>
              <option value="CASHIER">CASHIER</option>
              <option value="MANAGER">MANAGER</option>
              <option value="OWNER">OWNER</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <input
              value={sArea}
              onChange={(e) => setSArea(e.target.value)}
              placeholder="Zone (ALL / AC / Garden)"
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-orange-700 px-3.5 py-1.5 text-xs font-bold text-white"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Staff</span>
            </button>
          </div>
          {staffMsg && <div className="text-xs font-semibold text-emerald-700">{staffMsg}</div>}
        </form>

        <div className="space-y-2">
          {staff.map((u) => (
            <div
              key={u.id}
              className="flex items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5 text-xs"
            >
              <div>
                <div className="font-bold text-stone-900">{u.name}</div>
                <div className="text-stone-500">
                  {u.email} • Zone: {u.assignedArea}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-stone-100 px-2.5 py-1 font-extrabold text-stone-700">
                  {u.role}
                </span>
                <button
                  type="button"
                  onClick={() => toggleStaffActive(u)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    u.isActive
                      ? "bg-emerald-100 text-emerald-800 hover:bg-red-100 hover:text-red-700"
                      : "bg-red-100 text-red-700 hover:bg-emerald-100 hover:text-emerald-800"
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
