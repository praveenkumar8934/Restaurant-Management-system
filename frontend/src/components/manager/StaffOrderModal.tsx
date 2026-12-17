"use client";

import React, { useState } from "react";
import { X, Plus, Minus, Check } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { MenuItem, TableInfo } from "@/lib/types";

interface StaffOrderModalProps {
  open: boolean;
  onClose: () => void;
  token: string;
  tables: TableInfo[];
  menuItems: MenuItem[];
  onCreated: () => Promise<void>;
}

export function StaffOrderModal({
  open,
  onClose,
  token,
  tables,
  menuItems,
  onCreated,
}: StaffOrderModalProps) {
  const [tableId, setTableId] = useState(tables[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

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
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-stone-900">
              Place Order on Behalf of Table
            </h3>
            <p className="text-xs text-stone-500">For guests who prefer staff-assisted ordering</p>
          </div>
          <button onClick={onClose} className="rounded-full bg-stone-100 p-2 text-stone-600">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Select Table</label>
            <select
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-semibold"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (#{t.number}) — {t.area} [{t.status}]
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {availableItems.map((item) => {
              const qty = quantities[item.id] || 0;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-stone-200 px-3 py-2"
                >
                  <div>
                    <div className="text-sm font-bold text-stone-900">{item.name}</div>
                    <div className="text-xs text-stone-500">{formatINR(item.price)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjust(item.id, -1)}
                      className="rounded-lg border border-stone-200 p-1.5 text-stone-600"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold">{qty}</span>
                    <button
                      type="button"
                      onClick={() => adjust(item.id, 1)}
                      className="rounded-lg border border-stone-200 p-1.5 text-stone-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Special notes for kitchen..."
            className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
          />
        </div>

        <div className="border-t border-stone-100 p-4">
          <button
            type="button"
            disabled={submitting || selectedEntries.length === 0}
            onClick={handleSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>
              {submitting
                ? "Sending..."
                : `Send Order (${selectedEntries.reduce((s, i) => s + (quantities[i.id] || 0), 0)} items)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
