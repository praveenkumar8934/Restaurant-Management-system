"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  BellRing,
  Receipt,
  Star,
  Wifi,
  Clock,
  Phone,
  Instagram,
  Utensils,
  Check,
  ExternalLink,
} from "lucide-react";
import { RestaurantInfo } from "@/lib/types";
import { buildGoogleReviewUrl } from "@/lib/format";

interface ServiceMenuModalProps {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantInfo;
  tableNumber: number;
  hasOrders: boolean;
  onCallWaiter: (reason: string) => Promise<void>;
  onRequestItem: (itemLabel: string) => Promise<void>;
  onRequestBill: () => Promise<void>;
}

const WAITER_REASONS = ["Need Water", "Need Assistance", "Clean Table", "Other"];
const QUICK_ITEMS = ["Extra Cutlery", "Tissues", "Water Bottle", "Sauces & Chutney"];

export function ServiceMenuModal({
  open,
  onClose,
  restaurant,
  tableNumber,
  hasOrders,
  onCallWaiter,
  onRequestItem,
  onRequestBill,
}: ServiceMenuModalProps) {
  const [busy, setBusy] = useState(false);
  const [sentMessage, setSentMessage] = useState("");
  const [copiedWifi, setCopiedWifi] = useState(false);

  useEffect(() => {
    if (open) setSentMessage("");
  }, [open]);

  if (!open) return null;

  const trigger = async (fn: () => Promise<void>, successText: string) => {
    setBusy(true);
    try {
      await fn();
      setSentMessage(successText);
    } finally {
      setBusy(false);
    }
  };

  const copyWifi = () => {
    if (restaurant.wifiPassword && navigator.clipboard) {
      navigator.clipboard.writeText(restaurant.wifiPassword);
      setCopiedWifi(true);
      setTimeout(() => setCopiedWifi(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Table {tableNumber} Service Options</h2>
            <p className="text-xs text-stone-500">One tap notifies our floor team immediately</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close service options"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-stone-700 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {sentMessage && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{sentMessage}</span>
          </div>
        )}

        {/* Call Waiter */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <BellRing className="h-4 w-4 text-orange-700" />
            <span>Call Waiter</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {WAITER_REASONS.map((reason) => (
              <button
                key={reason}
                disabled={busy}
                onClick={() =>
                  trigger(() => onCallWaiter(reason), `Waiter notified for Table ${tableNumber}: ${reason}`)
                }
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm font-medium text-stone-800 hover:border-orange-500 hover:bg-orange-50 active:scale-[0.98] transition disabled:opacity-50"
              >
                {reason}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Items */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <Utensils className="h-4 w-4 text-orange-700" />
            <span>Request Table Items</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_ITEMS.map((item) => (
              <button
                key={item}
                disabled={busy}
                onClick={() =>
                  trigger(() => onRequestItem(item), `Requested "${item}" for Table ${tableNumber}`)
                }
                className="rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:border-orange-500 hover:text-orange-800 transition disabled:opacity-50"
              >
                + {item}
              </button>
            ))}
          </div>
        </div>

        {/* Request Bill + Google Review */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-stone-100 pt-4">
          <button
            disabled={busy || !hasOrders}
            onClick={async () => {
              await onRequestBill();
              onClose();
            }}
            className="flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-3 text-sm font-bold text-white hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400"
          >
            <Receipt className="h-4 w-4" />
            <span>{hasOrders ? "Request Bill & Pay" : "Place an order before requesting bill"}</span>
          </button>

          <a
            href={buildGoogleReviewUrl(restaurant.googlePlaceId)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900 hover:bg-amber-100 transition"
          >
            <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
            <span>Leave a Google Review</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Restaurant Info & Wi-Fi */}
        <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-4 space-y-2.5 text-xs text-stone-600">
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
            Restaurant Info & Wi-Fi
          </h3>
          {restaurant.wifiSsid && (
            <div className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-stone-200">
              <div className="flex items-center gap-2">
                <Wifi className="h-4 w-4 text-orange-700" />
                <div>
                  <div className="font-semibold text-stone-900">{restaurant.wifiSsid}</div>
                  <div className="text-[11px] text-stone-500">Password: {restaurant.wifiPassword}</div>
                </div>
              </div>
              <button
                onClick={copyWifi}
                className="rounded-lg bg-stone-100 px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-200"
              >
                {copiedWifi ? "Copied!" : "Copy"}
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-stone-400" />
            <span>{restaurant.openingHours}</span>
          </div>
          {restaurant.phone && (
            <div className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-stone-400" />
              <span>{restaurant.phone}</span>
            </div>
          )}
          {restaurant.instagramUrl && (
            <a
              href={restaurant.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-orange-700 font-medium hover:underline"
            >
              <Instagram className="h-3.5 w-3.5" />
              <span>Follow us on Instagram</span>
            </a>
          )}
          {(restaurant.gstNumber || restaurant.fssaiNumber) && (
            <div className="pt-1 border-t border-stone-200 text-[11px] text-stone-400">
              GSTIN: {restaurant.gstNumber || "Pending"} • FSSAI: {restaurant.fssaiNumber || "Pending"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
