"use client";

import React, { useState, useEffect } from "react";
import { X, Plus, Minus, AlertCircle, Clock } from "lucide-react";
import { MenuAddOn, MenuItem, MenuVariant } from "@/lib/types";
import { formatINR } from "@/lib/format";
import { resolveImageUrl } from "@/lib/api";
import {
  MENU_COPY,
  MenuLanguage,
  getAllergenRawLabel,
  getLocalizedDish,
  getLocalizedTag,
} from "@/lib/menuI18n";
import { SpiceBadge, VegMarker } from "./VegMarker";

interface ItemDetailModalProps {
  item: MenuItem | null;
  lang?: MenuLanguage;
  onClose: () => void;
  onAddToCart: (params: {
    item: MenuItem;
    quantity: number;
    variant?: MenuVariant;
    addOns: MenuAddOn[];
    note: string;
  }) => void;
}

export function ItemDetailModal({ item, lang = "en", onClose, onAddToCart }: ItemDetailModalProps) {
  const [selectedVariant, setSelectedVariant] = useState<MenuVariant | undefined>(undefined);
  const [selectedAddOns, setSelectedAddOns] = useState<MenuAddOn[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (item) {
      const def = item.variants.find((v) => v.isDefault) || item.variants[0];
      setSelectedVariant(def);
      setSelectedAddOns([]);
      setQuantity(1);
      setNote("");
    }
  }, [item]);

  if (!item) return null;

  const toggleAddOn = (addOn: MenuAddOn) => {
    setSelectedAddOns((prev) =>
      prev.some((a) => a.id === addOn.id)
        ? prev.filter((a) => a.id !== addOn.id)
        : [...prev, addOn]
    );
  };

  const unitPrice =
    item.price +
    (selectedVariant?.priceDelta || 0) +
    selectedAddOns.reduce((s, a) => s + a.price, 0);
  const totalPrice = unitPrice * quantity;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="relative h-52 w-full bg-stone-100">
          {item.imageUrl ? (
            <img
              src={resolveImageUrl(item.imageUrl)}
              alt={item.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-amber-50 text-amber-800/50 text-sm font-medium">
              {item.name}
            </div>
          )}
          <button
            onClick={onClose}
            aria-label="Close item details"
            className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-stone-800 shadow-md hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {(() => {
            const copy = MENU_COPY[lang];
            const localized = getLocalizedDish(item, lang);
            const prepMins = item.prepMinutes ?? 15;
            return (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <VegMarker isVeg={item.isVeg} />
                      <SpiceBadge level={item.spiceLevel} />
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                        <Clock className="h-3 w-3 text-orange-700" />
                        ~{prepMins} {copy.prepMinUnit}
                      </span>
                      {item.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800"
                        >
                          {getLocalizedTag(t, lang)}
                        </span>
                      ))}
                    </div>
                    <h3 className="text-xl font-bold text-stone-900">{localized.name}</h3>
                  </div>
                  <div className="text-lg font-bold text-stone-900 whitespace-nowrap">
                    {formatINR(item.price)}
                  </div>
                </div>

                {localized.description && (
                  <p className="text-sm leading-relaxed text-stone-600">{localized.description}</p>
                )}

                {item.allergens.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs text-stone-600 bg-amber-50/70 border border-amber-200/70 rounded-xl px-3 py-2 flex-wrap">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span className="font-semibold text-amber-900">{copy.containsAllergens}</span>
                    {item.allergens.map((a) => (
                      <span
                        key={a}
                        className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700 border border-amber-200"
                      >
                        {getAllergenRawLabel(a, lang)}
                      </span>
                    ))}
                  </div>
                )}
              </>
            );
          })()}

          {item.variants.length > 0 && (
            <div className="space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-stone-900">
                  {item.variants[0].groupName || "Choose Option"}
                </span>
                <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                  Required
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {item.variants.map((v) => {
                  const active = selectedVariant?.id === v.id;
                  return (
                    <button
                      type="button"
                      key={v.id}
                      onClick={() => setSelectedVariant(v)}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                        active
                          ? "border-orange-600 bg-orange-50/70 font-semibold text-orange-950"
                          : "border-stone-200 hover:border-stone-300"
                      }`}
                    >
                      <span>{v.name}</span>
                      <span className="text-xs text-stone-600">
                        {v.priceDelta === 0
                          ? "Included"
                          : v.priceDelta > 0
                          ? `+${formatINR(v.priceDelta)}`
                          : formatINR(v.priceDelta)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {item.addOns.length > 0 && (
            <div className="space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-stone-900">Add-ons</span>
                <span className="text-xs text-stone-500">Optional</span>
              </div>
              <div className="space-y-2">
                {item.addOns.map((a) => {
                  const checked = selectedAddOns.some((s) => s.id === a.id);
                  return (
                    <label
                      key={a.id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition ${
                        checked ? "border-orange-600 bg-orange-50/50" : "border-stone-200"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddOn(a)}
                          className="h-4 w-4 rounded accent-orange-700"
                        />
                        <VegMarker isVeg={a.isVeg} />
                        <span className="text-stone-800">{a.name}</span>
                      </div>
                      <span className="font-medium text-stone-700">+{formatINR(a.price)}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-stone-100 pt-3">
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500 mb-1.5">
              Special Cooking Instructions
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={180}
              placeholder="e.g., Less spicy, no onion/garlic, extra crispy..."
              className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-600"
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <div className="flex items-center rounded-xl border border-stone-200 bg-stone-50">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="p-3 text-stone-700 hover:text-stone-950"
                aria-label="Decrease quantity"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-sm font-bold">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                className="p-3 text-stone-700 hover:text-stone-950"
                aria-label="Increase quantity"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!item.isAvailable}
              onClick={() => {
                onAddToCart({
                  item,
                  quantity,
                  variant: selectedVariant,
                  addOns: selectedAddOns,
                  note: note.trim(),
                });
                onClose();
              }}
              className="flex-1 rounded-xl bg-orange-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:bg-stone-300"
            >
              {item.isAvailable
                ? `${lang === "hi" ? "कार्ट में जोड़ें" : "Add to Cart"} • ${formatINR(totalPrice)}`
                : MENU_COPY[lang].soldOut}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
