"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Download, RefreshCw, ExternalLink, Printer, Wifi } from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";
import { RestaurantInfo, TableInfo } from "@/lib/types";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface TablesQrTabProps {
  token: string;
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  onReload: () => Promise<void>;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

export function TablesQrTab({
  token,
  restaurant,
  tables,
  onReload,
  mode = "dark",
  theme,
}: TablesQrTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [number, setNumber] = useState(String(tables.length + 1));
  const [name, setName] = useState(`Table ${tables.length + 1}`);
  const [area, setArea] = useState("AC");
  const [capacity, setCapacity] = useState("4");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [printTable, setPrintTable] = useState<TableInfo | null>(null);

  useEffect(() => {
    if (!printTable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPrintTable(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [printTable]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      await apiFetch("/api/manager/tables", {
        method: "POST",
        token,
        body: JSON.stringify({
          number: Number(number),
          name: name.trim(),
          area,
          capacity: Number(capacity),
        }),
      });
      const nextNum = Number(number) + 1;
      setNumber(String(nextNum));
      setName(`Table ${nextNum}`);
      await onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create table");
    } finally {
      setCreating(false);
    }
  };

  const handleRegenerate = async (tableId: string) => {
    setError("");
    try {
      await apiFetch(`/api/manager/tables/${tableId}/regenerate-qr`, {
        method: "POST",
        token,
      });
      await onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not regenerate QR");
    }
  };

  const downloadPng = async (table: TableInfo) => {
    setError("");
    try {
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
      const qs = baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : "";
      const res = await fetch(`${API_URL}/api/manager/tables/${table.id}/qr.png${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not download QR PNG");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `table-${table.number}-qr.png`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Download failed");
    }
  };

  const printModal =
    printTable && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
            onClick={() => setPrintTable(null)}
          >
            <div
              className={`${s.modal} w-full max-w-sm p-6 text-center space-y-4`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Printable high-contrast white tent card */}
              <div className="rounded-2xl border-2 border-slate-900 bg-white p-6 space-y-4 text-slate-950">
                <div className="text-xs font-bold uppercase tracking-widest text-orange-700">
                  Scan to Order &amp; Pay
                </div>
                <h2 className="text-2xl font-black text-slate-950">{restaurant.name}</h2>
                <div className="inline-block rounded-full bg-slate-900 px-5 py-1.5 text-lg font-black text-white">
                  TABLE {printTable.number}
                </div>
                {printTable.qrDataUrl && (
                  <img
                    src={printTable.qrDataUrl}
                    alt={`Table ${printTable.number} QR`}
                    className="mx-auto h-52 w-52"
                  />
                )}
                <p className="text-xs text-slate-600">
                  No app install • Order, Call Waiter &amp; Pay by UPI
                </p>
                {restaurant.wifiSsid && (
                  <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 flex items-center justify-center gap-2">
                    <Wifi className="h-3.5 w-3.5 text-orange-700" />
                    <span>
                      Wi-Fi: <strong>{restaurant.wifiSsid}</strong> • Pass:{" "}
                      <strong>{restaurant.wifiPassword}</strong>
                    </span>
                  </div>
                )}
              </div>

              <div className="flex gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`flex-1 rounded-xl py-2.5 text-xs font-extrabold ${t.ctaCls}`}
                >
                  Print / Save as PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintTable(null)}
                  className={`rounded-xl px-4 py-2.5 text-xs font-bold ${s.ghostBtn}`}
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Create Table Form */}
      <form onSubmit={handleCreate} className={`${s.tile} p-5 space-y-3.5`}>
        <div className={`text-sm font-extrabold ${s.headingText}`}>
          Create New Table &amp; QR Code
        </div>
        {error && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              isLight
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-rose-400/35 bg-rose-500/15 text-rose-200"
            }`}
          >
            {error}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <input
            type="number"
            min={1}
            required
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Table #"
            className={s.input}
          />
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g., Table 9)"
            className={s.input}
          />
          <select value={area} onChange={(e) => setArea(e.target.value)} className={s.input}>
            <option value="AC" className={s.option}>
              AC Hall
            </option>
            <option value="Garden" className={s.option}>
              Garden
            </option>
            <option value="Rooftop" className={s.option}>
              Rooftop
            </option>
            <option value="Main Hall" className={s.option}>
              Main Hall
            </option>
          </select>
          <input
            type="number"
            min={1}
            max={24}
            required
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Seats"
            className={s.input}
          />
          <button
            type="submit"
            disabled={creating}
            className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold disabled:opacity-50 transition ${t.ctaCls}`}
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? "Creating..." : "Create Table"}</span>
          </button>
        </div>
      </form>

      {/* QR Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tables.map((tbl) => (
          <div
            key={tbl.id}
            className={`${s.tile} p-4 flex flex-col justify-between space-y-3`}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className={`text-base font-extrabold ${s.headingText}`}>
                  {tbl.name} (#{tbl.number})
                </div>
                <div className={`text-xs ${s.mutedText}`}>
                  {tbl.area} • {tbl.capacity} Seats
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${t.badgeCls}`}
              >
                {tbl.status}
              </span>
            </div>

            {tbl.qrDataUrl && (
              <div
                className={`mx-auto rounded-2xl border bg-white p-2.5 ${
                  isLight ? "border-slate-200 shadow-sm" : "border-white/20 shadow-inner"
                }`}
              >
                <img src={tbl.qrDataUrl} alt={`QR for ${tbl.name}`} className="h-36 w-36" />
              </div>
            )}

            <div className={`text-[11px] break-all line-clamp-1 ${s.subtleText}`}>
              {tbl.menuUrl}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadPng(tbl)}
                className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${s.ghostBtn}`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintTable(tbl)}
                className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${s.ghostBtn}`}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Card</span>
              </button>
              <a
                href={`/t/${restaurant.slug}/${tbl.qrToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                  isLight
                    ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
                    : "border-cyan-400/30 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25"
                }`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Menu</span>
              </a>
              <button
                type="button"
                onClick={() => handleRegenerate(tbl.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                  isLight
                    ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "border-rose-400/30 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                }`}
                title="Revoke old QR token and generate a new one"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Revoke/Regen</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {printModal}
    </div>
  );
}
