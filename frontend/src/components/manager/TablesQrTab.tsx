"use client";

import React, { useState } from "react";
import { Plus, Download, RefreshCw, ExternalLink, Printer, Wifi } from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";
import { RestaurantInfo, TableInfo } from "@/lib/types";

interface TablesQrTabProps {
  token: string;
  restaurant: RestaurantInfo;
  tables: TableInfo[];
  onReload: () => Promise<void>;
}

export function TablesQrTab({ token, restaurant, tables, onReload }: TablesQrTabProps) {
  const [number, setNumber] = useState(String(tables.length + 1));
  const [name, setName] = useState(`Table ${tables.length + 1}`);
  const [area, setArea] = useState("AC");
  const [capacity, setCapacity] = useState("4");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [printTable, setPrintTable] = useState<TableInfo | null>(null);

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
      setNumber(String(Number(number) + 1));
      setName(`Table ${Number(number) + 1}`);
      await onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create table");
    } finally {
      setCreating(false);
    }
  };

  const handleRegenerate = async (tableId: string) => {
    await apiFetch(`/api/manager/tables/${tableId}/regenerate-qr`, {
      method: "POST",
      token,
    });
    await onReload();
  };

  const downloadPng = async (table: TableInfo) => {
    const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
    const qs = baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : "";
    const res = await fetch(`${API_URL}/api/manager/tables/${table.id}/qr.png${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `table-${table.number}-qr.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Create Table Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
      >
        <div className="text-sm font-extrabold text-stone-900">Create New Table &amp; QR Code</div>
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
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
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g., Table 9)"
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
          />
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
          >
            <option value="AC">AC Hall</option>
            <option value="Garden">Garden</option>
            <option value="Rooftop">Rooftop</option>
            <option value="Main Hall">Main Hall</option>
          </select>
          <input
            type="number"
            min={1}
            max={24}
            required
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Seats"
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={creating}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-700 px-4 py-2 text-xs font-bold text-white hover:bg-orange-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? "Creating..." : "Create Table"}</span>
          </button>
        </div>
      </form>

      {/* QR Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tables.map((t) => (
          <div
            key={t.id}
            className="rounded-2xl border border-stone-200 bg-white p-4 flex flex-col justify-between space-y-3"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-base font-extrabold text-stone-900">
                  {t.name} (#{t.number})
                </div>
                <div className="text-xs text-stone-500">
                  {t.area} • {t.capacity} Seats
                </div>
              </div>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                {t.status}
              </span>
            </div>

            {t.qrDataUrl && (
              <div className="mx-auto rounded-2xl border border-stone-200 bg-white p-2">
                <img src={t.qrDataUrl} alt={`QR for ${t.name}`} className="h-40 w-40" />
              </div>
            )}

            <div className="text-[11px] text-stone-400 break-all line-clamp-1">{t.menuUrl}</div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadPng(t)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintTable(t)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Card</span>
              </button>
              <a
                href={`/t/${restaurant.slug}/${t.qrToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-orange-50 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Menu</span>
              </a>
              <button
                type="button"
                onClick={() => handleRegenerate(t.id)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50/50 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                title="Revoke old QR token and generate a new one"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Revoke/Regen</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Printable Branded QR Table Tent Modal */}
      {printTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4">
            <div className="rounded-2xl border-2 border-stone-900 p-6 space-y-4">
              <div className="text-xs font-bold uppercase tracking-widest text-orange-700">
                Scan to Order &amp; Pay
              </div>
              <h2 className="text-2xl font-black text-stone-950">{restaurant.name}</h2>
              <div className="inline-block rounded-full bg-stone-900 px-5 py-1.5 text-lg font-black text-white">
                TABLE {printTable.number}
              </div>
              {printTable.qrDataUrl && (
                <img
                  src={printTable.qrDataUrl}
                  alt={`Table ${printTable.number} QR`}
                  className="mx-auto h-52 w-52"
                />
              )}
              <p className="text-xs text-stone-600">
                No app install • No login • Order, Call Waiter &amp; Pay by UPI
              </p>
              {restaurant.wifiSsid && (
                <div className="rounded-xl bg-stone-100 px-3 py-2 text-xs text-stone-700 flex items-center justify-center gap-2">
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
                className="flex-1 rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white"
              >
                Print / Save as PDF
              </button>
              <button
                type="button"
                onClick={() => setPrintTable(null)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold text-stone-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
