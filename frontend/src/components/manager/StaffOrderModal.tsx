"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Minus, Check } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { MenuItem, TableInfo } from "@/lib/types";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface StaffOrderModalProps {
  open: boolean;
  onClose: () => void;
  token: string;
  tables: TableInfo[];
  menuItems: MenuItem[];
  onCreated: () => Promise<void>;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

export function StaffOrderModal({
  open,
  onClose,
  token,
  tables,
  menuItems,
  onCreated,
  mode = "dark",
  theme,
}: StaffOrderModalProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [tableId, setTableId] = useState(tables[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && (!tableId || !tables.some((tbl) => tbl.id === tableId)) && tables[0]?.id) {
      setTableId(tables[0].id);
    }
    if (open) setError("");
  }, [open, tables, tableId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const availableItems = menuItems.filter((i) => i.isAvailable);
  const selectedEntries = availableItems.filter((i) => (quantities[i.id] || 0) > 0);

  const adjust = (id: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  const handleSubmit = async () => {
    if (!tableId || selectedEntries.length === 0) return;
    setSubmitting(true);
    setError("");
    try {
      await apiFetch("/api/manager/orders", {
        method: "POST",
        token,
        body: JSON.stringify({
          tableId,
          notes,
          items: selectedEntries.map((i) => ({
            itemId: i.id,
            quantity: quantities[i.id],
          })),
        }),
      });
      setQuantities({});
      setNotes("");
      await onCreated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not place order");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className={`${s.modal} flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex items-center justify-between border-b px-6 py-4 ${s.divider}`}>
          <div>
            <h3 className={`text-lg font-extrabold ${s.headingText}`}>
              Place Order on Behalf of Table
            </h3>
            <p className={`text-xs ${s.mutedText}`}>For guests who prefer staff-assisted ordering</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl p-2 ${s.ghostBtn}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={`flex-1 overflow-y-auto p-5 space-y-4 ${s.scrollCls}`}>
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

          <div>
            <label
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
            >
              Select Table
            </label>
            <select
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              className={`${s.input} font-semibold`}
            >
              {tables.map((tbl) => (
                <option key={tbl.id} value={tbl.id} className={s.option}>
                  {tbl.name} (#{tbl.number}) — {tbl.area} [{tbl.status}]
                </option>
              ))}
            </select>
          </div>

          <div className={`space-y-2 max-h-72 overflow-y-auto pr-1 ${s.scrollCls}`}>
            {availableItems.length === 0 ? (
              <div
                className={`rounded-xl border border-dashed p-6 text-center text-xs ${
                  isLight ? "border-slate-300 text-slate-500" : "border-white/15 text-slate-400"
                }`}
              >
                No active in-stock dishes found.
              </div>
            ) : (
              availableItems.map((item) => {
                const qty = quantities[item.id] || 0;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition ${
                      qty > 0 ? t.activeNavCls : s.tile
                    }`}
                  >
                    <div>
                      <div className={`text-sm font-bold ${s.headingText}`}>{item.name}</div>
                      <div className="text-xs font-semibold" style={{ color: t.accentHex }}>
                        {formatINR(item.price)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adjust(item.id, -1)}
                        className={`rounded-lg p-1.5 ${s.ghostBtn}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className={`w-5 text-center text-xs font-bold ${s.headingText}`}>
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjust(item.id, 1)}
                        className={`rounded-lg p-1.5 ${s.ghostBtn}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Special notes for kitchen..."
            className={s.input}
          />
        </div>

        <div className={`border-t p-4 ${s.divider}`}>
          <button
            type="button"
            disabled={submitting || !tableId || selectedEntries.length === 0}
            onClick={handleSubmit}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold disabled:opacity-50 transition ${t.ctaCls}`}
          >
            <Check className="h-4 w-4" />
            <span>
              {submitting
                ? "Sending..."
                : `Send Order (${selectedEntries.reduce((sum, i) => sum + (quantities[i.id] || 0), 0)} items)`}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
