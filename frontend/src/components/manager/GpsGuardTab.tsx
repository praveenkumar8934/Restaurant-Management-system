"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  MapPin,
  ShieldCheck,
  ShieldAlert,
  Navigation,
  Save,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { RestaurantInfo } from "@/lib/types";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface GpsGuardTabProps {
  token: string;
  restaurant: RestaurantInfo;
  onReload: () => Promise<void>;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

interface GpsBlockedLog {
  id: string;
  userName: string;
  action: string;
  detailsJson: string;
  createdAt: string;
}

const RADIUS_PRESETS = [
  { value: 50, label: "50m • Tight Indoor" },
  { value: 100, label: "100m • Recommended" },
  { value: 150, label: "150m • Multi-Floor" },
  { value: 300, label: "300m • Large / Patio" },
];

export function GpsGuardTab({
  token,
  restaurant,
  onReload,
  mode = "dark",
  theme,
}: GpsGuardTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [enabled, setEnabled] = useState(Boolean(restaurant.gpsGuardEnabled));
  const [latitude, setLatitude] = useState(
    restaurant.gpsLatitude != null ? String(restaurant.gpsLatitude) : ""
  );
  const [longitude, setLongitude] = useState(
    restaurant.gpsLongitude != null ? String(restaurant.gpsLongitude) : ""
  );
  const [radiusMeters, setRadiusMeters] = useState(restaurant.gpsRadiusMeters ?? 100);
  const [pasteCoord, setPasteCoord] = useState("");
  const [locating, setLocating] = useState(false);
  const [accuracyMsg, setAccuracyMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [logs, setLogs] = useState<GpsBlockedLog[]>([]);

  useEffect(() => {
    setEnabled(Boolean(restaurant.gpsGuardEnabled));
    setLatitude(restaurant.gpsLatitude != null ? String(restaurant.gpsLatitude) : "");
    setLongitude(restaurant.gpsLongitude != null ? String(restaurant.gpsLongitude) : "");
    setRadiusMeters(restaurant.gpsRadiusMeters ?? 100);
  }, [
    restaurant.gpsGuardEnabled,
    restaurant.gpsLatitude,
    restaurant.gpsLongitude,
    restaurant.gpsRadiusMeters,
  ]);

  const fetchBlockedLogs = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: GpsBlockedLog[] }>("/api/manager/gps-logs", { token });
      setLogs(res.logs || []);
    } catch {
      // ignore non-critical log fetch failures
    }
  }, [token]);

  useEffect(() => {
    fetchBlockedLogs();
  }, [fetchBlockedLogs]);

  const handleCaptureCurrentLocation = () => {
    setErrorMsg("");
    setSavedMsg("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMsg("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setAccuracyMsg(`Captured current GPS (accuracy ±${Math.round(pos.coords.accuracy)}m)`);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setErrorMsg(
          err.code === 1
            ? "Location permission denied. Please allow location access in your browser."
            : "Could not read GPS location. You can paste coordinates from Google Maps below."
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handlePasteCoordinates = (val: string) => {
    setPasteCoord(val);
    const match = val.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        setLatitude(lat.toFixed(6));
        setLongitude(lng.toFixed(6));
        setErrorMsg("");
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSavedMsg("");

    const parsedLat = latitude.trim() ? Number(latitude.trim()) : null;
    const parsedLng = longitude.trim() ? Number(longitude.trim()) : null;

    if (enabled && (parsedLat === null || parsedLng === null)) {
      setErrorMsg(
        "Please capture your current GPS location or enter Latitude & Longitude before turning on GPS Guard."
      );
      return;
    }

    if (
      parsedLat !== null &&
      (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)
    ) {
      setErrorMsg("Latitude must be between -90 and 90.");
      return;
    }
    if (
      parsedLng !== null &&
      (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)
    ) {
      setErrorMsg("Longitude must be between -180 and 180.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/manager/settings", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          gpsGuardEnabled: enabled,
          gpsLatitude: parsedLat,
          gpsLongitude: parsedLng,
          gpsRadiusMeters: Math.min(5000, Math.max(20, Number(radiusMeters) || 100)),
        }),
      });
      await onReload();
      setSavedMsg(
        enabled
          ? `GPS Guard enabled! Guests must be within ${radiusMeters}m to place orders.`
          : "GPS Guard turned off. Saved settings."
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save GPS Guard settings");
    } finally {
      setSaving(false);
    }
  };

  const hasValidPin =
    latitude.trim() !== "" &&
    longitude.trim() !== "" &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  return (
    <div className="space-y-6">
      {/* Header Status Card */}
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
            {enabled ? <ShieldCheck className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-lg font-extrabold ${s.headingText}`}>
                Restaurant GPS Order Guard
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
                {enabled ? `ACTIVE • ${radiusMeters}m RANGE` : "DISABLED"}
              </span>
            </div>
            <p className={`text-xs mt-1 ${s.mutedText}`}>
              Blocks fake or prank QR orders placed remotely from outside the restaurant. Only
              customers physically inside your selected radius can submit orders (waiter-assisted
              POS orders remain unaffected).
            </p>
          </div>
        </div>

        {/* Sleek Custom Toggle Pill (replaces harsh default browser checkbox) */}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled((prev) => !prev);
            setSavedMsg("");
          }}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-3 self-start sm:self-center rounded-xl border px-3.5 py-2.5 transition ${s.ghostBtn}`}
        >
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              enabled
                ? "bg-emerald-500"
                : isLight
                  ? "bg-slate-300"
                  : "bg-white/20"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                enabled ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </span>
          <span className={`text-xs font-extrabold ${s.headingText}`}>
            {enabled ? "GPS Guard On" : "Enable GPS Guard"}
          </span>
        </button>
      </div>

      {/* Main Configuration Form */}
      <form onSubmit={handleSave} className={`${s.tile} p-5 space-y-5`}>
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

        {/* Step 1: Set Restaurant Location */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className={`text-sm font-extrabold flex items-center gap-1.5 ${s.headingText}`}>
                <MapPin className="h-4 w-4" style={{ color: t.accentHex }} />
                <span>1. Restaurant Center Coordinates</span>
              </h3>
              <p className={`text-xs ${s.mutedText}`}>
                Stand inside your restaurant and click capture, or paste coordinates from Google Maps.
              </p>
            </div>

            <button
              type="button"
              disabled={locating}
              onClick={handleCaptureCurrentLocation}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60 ${s.ghostBtn}`}
            >
              <Navigation className="h-3.5 w-3.5" style={{ color: t.accentHex }} />
              <span>{locating ? "Capturing GPS..." : "Use My Current Location"}</span>
            </button>
          </div>

          {accuracyMsg && (
            <div
              className={`text-xs font-semibold ${
                isLight ? "text-emerald-700" : "text-emerald-300"
              }`}
            >
              {accuracyMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                className={`block text-[11px] font-bold uppercase tracking-wide mb-1 ${s.mutedText}`}
              >
                Latitude
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="e.g., 28.613939"
                className={s.input}
              />
            </div>

            <div>
              <label
                className={`block text-[11px] font-bold uppercase tracking-wide mb-1 ${s.mutedText}`}
              >
                Longitude
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="e.g., 77.209021"
                className={s.input}
              />
            </div>

            <div>
              <label
                className={`block text-[11px] font-bold uppercase tracking-wide mb-1 ${s.mutedText}`}
              >
                Quick Paste (Lat, Lng)
              </label>
              <input
                type="text"
                value={pasteCoord}
                onChange={(e) => handlePasteCoordinates(e.target.value)}
                placeholder="Paste 28.6139, 77.2090"
                className={s.input}
              />
            </div>
          </div>

          {hasValidPin && (
            <a
              href={`https://www.google.com/maps?q=${encodeURIComponent(
                `${latitude.trim()},${longitude.trim()}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold hover:underline"
              style={{ color: t.accentHex }}
            >
              <span>Verify restaurant pin on Google Maps</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        {/* Step 2: Radius Range */}
        <div className={`space-y-3 border-t pt-4 ${s.divider}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className={`text-sm font-extrabold ${s.headingText}`}>
                2. Allowed Ordering Range ({radiusMeters} meters)
              </h3>
              <p className={`text-xs ${s.mutedText}`}>
                Recommended 100m–150m to account for indoor mobile GPS drift while blocking outside
                orders.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={20}
                max={5000}
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value) || 100)}
                className={`${s.input} !w-20 !px-2.5 !py-1.5 font-bold text-center`}
              />
              <span className={`text-xs font-semibold ${s.mutedText}`}>m</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {RADIUS_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setRadiusMeters(preset.value)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  radiusMeters === preset.value ? t.activeNavCls : s.ghostBtn
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={20}
            max={500}
            step={10}
            value={Math.min(500, radiusMeters)}
            onChange={(e) => setRadiusMeters(Number(e.target.value))}
            className="w-full"
            style={{ accentColor: t.accentHex }}
          />
        </div>

        <div className={`flex items-center justify-end pt-2 border-t ${s.divider}`}>
          <button
            type="submit"
            disabled={saving}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold disabled:opacity-60 transition ${t.ctaCls}`}
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : "Save GPS Guard Settings"}</span>
          </button>
        </div>
      </form>

      {/* Blocked Outside Attempts Log */}
      <div className={`${s.tile} p-5 space-y-3`}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className={`text-sm font-extrabold ${s.headingText}`}>
              Blocked Out-of-Range Order Attempts
            </h3>
            <p className={`text-xs ${s.mutedText}`}>
              Real-time log of remote QR orders rejected outside your {radiusMeters}m restaurant
              radius.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchBlockedLogs}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${s.ghostBtn}`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {logs.length === 0 ? (
          <div
            className={`rounded-xl border p-4 text-xs text-center ${
              isLight
                ? "border-slate-200 bg-slate-50 text-slate-500"
                : "border-white/[0.08] bg-black/25 text-slate-400"
            }`}
          >
            No remote out-of-range order attempts blocked yet.
          </div>
        ) : (
          <div className={`space-y-2 max-h-64 overflow-y-auto pr-1 ${s.scrollCls}`}>
            {logs.map((log) => {
              let details: {
                tableNumber?: number;
                distanceMeters?: number;
                allowedRadiusMeters?: number;
              } = {};
              try {
                details = JSON.parse(log.detailsJson || "{}");
              } catch {
                // ignore malformed json
              }
              return (
                <div
                  key={log.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                    isLight
                      ? "border-rose-200 bg-rose-50/70"
                      : "border-rose-400/30 bg-rose-500/[0.1]"
                  }`}
                >
                  <div>
                    <span
                      className={`font-bold ${isLight ? "text-rose-800" : "text-rose-200"}`}
                    >
                      Table #{details.tableNumber ?? "?"}
                    </span>
                    <span className={`mx-1.5 ${s.subtleText}`}>•</span>
                    <span className={s.bodyText}>
                      Blocked {log.userName || "Guest"} (~{details.distanceMeters ?? "?"}m away,
                      limit {details.allowedRadiusMeters ?? "?"}m)
                    </span>
                  </div>
                  <span className={`text-[11px] font-medium ${s.mutedText}`}>
                    {formatTime(log.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
