"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Minus,
  Trash2,
  Clock,
  CheckCircle2,
  ChefHat,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  Gift,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { CartEntry, MemberOffer, Order, RestaurantInfo, TableSession } from "@/lib/types";
import { formatINR, formatTime, safeJsonParse } from "@/lib/format";
import { VegMarker } from "./VegMarker";

import { MENU_COPY, MenuLanguage, getLocalizedDish, getOrderEtaInfo } from "@/lib/menuI18n";

interface CartAndOrdersModalProps {
  open: boolean;
  initialTab?: "cart" | "orders";
  lang?: MenuLanguage;
  onClose: () => void;
  restaurant: RestaurantInfo;
  session: TableSession;
  cart: CartEntry[];
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveCartItems: (itemIds: string[]) => void;
  onPlaceOrder: (notes: string, sessionPin?: string) => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
  onReorderRound: (order: Order) => void;
  onOpenBill: () => void;
  onOpenLogin?: () => void;
  offers?: MemberOffer[];
  gpsCheckState?: "idle" | "checking" | "verified" | "error";
  gpsCheckMessage?: string;
  onVerifyGps?: () => Promise<void>;
  unavailableWarning: Array<{ itemId: string; name: string }>;
}

const STATUS_STEPS = ["RECEIVED", "ACCEPTED", "PREPARING", "READY", "SERVED"] as const;

export function CartAndOrdersModal({
  open,
  initialTab = "cart",
  lang = "en",
  onClose,
  restaurant,
  session,
  cart,
  onUpdateQty,
  onRemoveCartItems,
  onPlaceOrder,
  onCancelOrder,
  onReorderRound,
  onOpenBill,
  onOpenLogin,
  offers = [],
  gpsCheckState = "idle",
  gpsCheckMessage = "",
  onVerifyGps,
  unavailableWarning,
}: CartAndOrdersModalProps) {
  const [tab, setTab] = useState<"cart" | "orders">(initialTab);
  const [orderNote, setOrderNote] = useState("");
  const [sessionPin, setSessionPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);

  if (!open) return null;

  const cartSubtotal = cart.reduce((sum, entry) => {
    const unit =
      entry.item.price +
      (entry.variant?.priceDelta || 0) +
      entry.addOns.reduce((s, a) => s + a.price, 0);
    return sum + unit * entry.quantity;
  }, 0);
  const estTax = Math.round((cartSubtotal * restaurant.taxRate) / 100 * 100) / 100;
  const estSvc = Math.round((cartSubtotal * restaurant.serviceChargeRate) / 100 * 100) / 100;
  const estTotal = Math.round((cartSubtotal + estTax + estSvc) * 100) / 100;

  const handlePlace = async () => {
    if (submitting || cart.length === 0) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      await onPlaceOrder(orderNote.trim(), sessionPin.trim() || undefined);
      setOrderNote("");
      setTab("orders");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not place order");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (orderId: string) => {
    setErrorMsg("");
    try {
      await onCancelOrder(orderId);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to cancel order");
    }
  };

  const ordersReversed = [...session.orders].reverse();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header & Tabs */}
        <div className="flex items-center justify-between border-b border-stone-100 px-5 pt-4 pb-3">
          <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setTab("cart")}
              className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${
                tab === "cart" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
              }`}
            >
              {MENU_COPY[lang].cartTab} ({cart.reduce((s, c) => s + c.quantity, 0)})
            </button>
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${
                tab === "orders" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
              }`}
            >
              {MENU_COPY[lang].ordersTab} ({session.orders.length})
            </button>
          </div>
          <button
            onClick={onClose}
            aria-label="Close cart and orders"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-stone-700 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {unavailableWarning.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveCartItems(unavailableWarning.map((u) => u.itemId));
                    setErrorMsg("");
                  }}
                  className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800"
                >
                  Remove Sold-Out Items ({unavailableWarning.map((u) => u.name).join(", ")})
                </button>
              )}
            </div>
          )}

          {tab === "cart" ? (
            cart.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <div className="text-base font-bold text-stone-800">Your cart is empty</div>
                <p className="text-xs text-stone-500">
                  Add delicious dishes from the menu, or switch to Table Orders to view active rounds.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-orange-700 px-5 py-2.5 text-sm font-bold text-white"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {cart.map((entry) => {
                    const unit =
                      entry.item.price +
                      (entry.variant?.priceDelta || 0) +
                      entry.addOns.reduce((s, a) => s + a.price, 0);
                    return (
                      <div
                        key={entry.cartKey}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-stone-200 p-3.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <VegMarker isVeg={entry.item.isVeg} />
                            <span className="font-bold text-sm text-stone-900">
                              {getLocalizedDish(entry.item, lang).name}
                            </span>
                          </div>
                          {entry.variant && (
                            <div className="text-xs text-stone-500">
                              {entry.variant.groupName}: {entry.variant.name}
                            </div>
                          )}
                          {entry.addOns.length > 0 && (
                            <div className="text-xs text-stone-500">
                              + {entry.addOns.map((a) => a.name).join(", ")}
                            </div>
                          )}
                          {entry.note && (
                            <div className="text-xs italic text-orange-800">Note: {entry.note}</div>
                          )}
                          <div className="text-xs font-semibold text-stone-700">
                            {formatINR(unit * entry.quantity)}
                          </div>
                        </div>

                        <div className="flex items-center rounded-xl border border-stone-200 bg-stone-50">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(entry.cartKey, -1)}
                            className="p-2 text-stone-700 hover:text-red-600"
                            aria-label="Decrease"
                          >
                            {entry.quantity === 1 ? (
                              <Trash2 className="h-3.5 w-3.5" />
                            ) : (
                              <Minus className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <span className="w-7 text-center text-xs font-bold">{entry.quantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(entry.cartKey, 1)}
                            className="p-2 text-stone-700 hover:text-stone-950"
                            aria-label="Increase"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Kitchen / Order Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="e.g., Serve starters first, birthday cake later..."
                    className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-600"
                  />
                </div>

                {restaurant.requireSessionPin && (
                  <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                    <label className="block text-xs font-bold text-amber-950">
                      Table Session PIN (Shown on table tent / ask waiter)
                    </label>
                    <input
                      type="text"
                      value={sessionPin}
                      onChange={(e) => setSessionPin(e.target.value)}
                      placeholder="Enter 4-digit table PIN"
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm outline-none focus:border-orange-600"
                    />
                  </div>
                )}

                {restaurant.gpsGuardEnabled && (
                  <div
                    className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-xs ${
                      gpsCheckState === "verified"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : gpsCheckState === "error"
                        ? "border-red-200 bg-red-50 text-red-900"
                        : "border-sky-200 bg-sky-50/80 text-sky-950"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {gpsCheckState === "verified" ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <MapPin className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold">
                          {gpsCheckState === "verified"
                            ? lang === "hi"
                              ? "रेस्टोरेंट लोकेशन सत्यापित ✓"
                              : "Inside Restaurant Verified ✓"
                            : lang === "hi"
                            ? `GPS सुरक्षा सक्रिय (${restaurant.gpsRadiusMeters ?? 100}m के भीतर)`
                            : `Restaurant GPS Guard Active (${restaurant.gpsRadiusMeters ?? 100}m range)`}
                        </div>
                        <div className="text-[11px] opacity-85 mt-0.5">
                          {gpsCheckMessage ||
                            (lang === "hi"
                              ? "ऑर्डर भेजने से पहले आपकी लोकेशन सत्यापित की जाएगी।"
                              : "Your device location is checked before sending the order to prevent fake orders.")}
                        </div>
                      </div>
                    </div>
                    {onVerifyGps && (
                      <button
                        type="button"
                        disabled={gpsCheckState === "checking"}
                        onClick={() => onVerifyGps()}
                        className="shrink-0 rounded-xl border border-current/25 bg-white px-3 py-1.5 text-[11px] font-bold hover:bg-stone-50 disabled:opacity-60"
                      >
                        {gpsCheckState === "checking"
                          ? "..."
                          : gpsCheckState === "verified"
                          ? "Recheck"
                          : "Verify"}
                      </button>
                    )}
                  </div>
                )}

                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-1.5 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>This Order Subtotal</span>
                    <span>{formatINR(cartSubtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST ({restaurant.taxRate}%)</span>
                    <span>{formatINR(estTax)}</span>
                  </div>
                  {restaurant.serviceChargeRate > 0 && (
                    <div className="flex justify-between">
                      <span>Service Charge ({restaurant.serviceChargeRate}%)</span>
                      <span>{formatINR(estSvc)}</span>
                    </div>
                  )}
                  {session.customerPhone ? (
                    (() => {
                      const activeOffer = offers.find((o) => o.code === session.appliedOfferCode);
                      const projectedSubtotal = session.subtotal + cartSubtotal;
                      const estSavings =
                        activeOffer && projectedSubtotal >= activeOffer.minSubtotal
                          ? Math.min(
                              activeOffer.discountType === "FLAT"
                                ? activeOffer.discountValue
                                : Math.round(((projectedSubtotal * activeOffer.discountValue) / 100) * 100) / 100,
                              activeOffer.maxDiscount ?? projectedSubtotal
                            )
                          : 0;
                      return (
                        <div className="flex items-center justify-between text-emerald-700 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            <Gift className="h-3.5 w-3.5" />
                            {activeOffer ? `Member Offer (${activeOffer.code})` : "VIP Member Active"}
                          </span>
                          <span>
                            {estSavings > 0
                              ? `Save ~${formatINR(estSavings)}`
                              : activeOffer
                              ? `Min ${formatINR(activeOffer.minSubtotal)}`
                              : "Ready"}
                          </span>
                        </div>
                      );
                    })()
                  ) : (
                    onOpenLogin && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenLogin();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Gift className="h-3.5 w-3.5 text-orange-600" />
                          Login to unlock ₹50 – 15% OFF &amp; WhatsApp Bill
                        </span>
                        <span className="text-orange-700 underline">Login</span>
                      </button>
                    )
                  )}
                  <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-stone-900">
                    <span>Estimated Order Total</span>
                    <span>{formatINR(estTotal)}</span>
                  </div>
                  <p className="text-[11px] text-stone-400 pt-1">
                    Pay after your meal. Orders attach directly to Table {session.table?.number}&apos;s shared bill.
                  </p>
                </div>
              </>
            )
          ) : ordersReversed.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ChefHat className="mx-auto h-10 w-10 text-stone-300" />
              <div className="text-sm font-bold text-stone-700">No orders sent to kitchen yet</div>
              <p className="text-xs text-stone-500">
                When anyone at Table {session.table?.number} places an order, live status appears here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {ordersReversed.map((order) => {
                const elapsedSec = Math.floor((nowMs - new Date(order.createdAt).getTime()) / 1000);
                const canCancel =
                  order.status === "RECEIVED" && elapsedSec <= restaurant.cancelWindowSeconds;
                const remainingCancel = Math.max(0, restaurant.cancelWindowSeconds - elapsedSec);
                const stepIdx = STATUS_STEPS.indexOf(
                  order.status as (typeof STATUS_STEPS)[number]
                );

                return (
                  <div
                    key={order.id}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      order.status === "CANCELLED"
                        ? "border-stone-200 bg-stone-50 opacity-70"
                        : "border-stone-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wide text-orange-700">
                          Round #{order.roundNumber}
                        </span>
                        <span className="ml-2 text-xs text-stone-400">
                          {formatTime(order.createdAt)}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          order.status === "READY"
                            ? "bg-emerald-100 text-emerald-800"
                            : order.status === "SERVED"
                            ? "bg-stone-100 text-stone-700"
                            : order.status === "CANCELLED"
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>

                    {order.status !== "CANCELLED" && (() => {
                      const eta = getOrderEtaInfo(order, nowMs);
                      const copy = MENU_COPY[lang];
                      return (
                        <div className="rounded-xl bg-stone-50 border border-stone-200/80 px-3 py-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-stone-700">
                              {copy.kitchenEtaPrefix}: ~{eta.totalMinutes} {copy.prepMinUnit}
                            </span>
                            <span
                              className={`font-bold tabular-nums ${
                                eta.isComplete
                                  ? "text-emerald-700"
                                  : eta.isOverdue
                                  ? "text-amber-700"
                                  : "text-orange-700"
                              }`}
                            >
                              {eta.isComplete
                                ? copy.readyServed
                                : eta.isOverdue
                                ? copy.almostReady
                                : `${copy.readyIn} ${eta.formattedRemaining}`}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                eta.isComplete
                                  ? "bg-emerald-500"
                                  : eta.isOverdue
                                  ? "bg-amber-500 animate-pulse"
                                  : "bg-orange-600"
                              }`}
                              style={{ width: `${eta.progressPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                    {order.status !== "CANCELLED" && (
                      <div className="grid grid-cols-5 gap-1">
                        {STATUS_STEPS.map((st, idx) => (
                          <div key={st} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                idx <= stepIdx ? "bg-orange-600" : "bg-stone-200"
                              }`}
                            />
                            <div
                              className={`text-[10px] text-center font-medium ${
                                idx <= stepIdx ? "text-stone-800" : "text-stone-400"
                              }`}
                            >
                              {st.charAt(0) + st.slice(1).toLowerCase()}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-1 text-sm">
                      {order.items.map((it) => {
                        const addOns = safeJsonParse<Array<{ name: string }>>(
                          it.addOnsJsonSnapshot,
                          []
                        );
                        const details = [
                          it.variantNameSnapshot,
                          ...addOns.map((a) => `+ ${a.name}`),
                        ]
                          .filter(Boolean)
                          .join(" • ");
                        return (
                          <div key={it.id} className="flex justify-between gap-2 text-stone-800">
                            <div>
                              <span>
                                {it.quantity} × {it.itemNameSnapshot}
                              </span>
                              {details && (
                                <div className="text-[11px] text-stone-500">{details}</div>
                              )}
                            </div>
                            <span className="font-medium whitespace-nowrap">
                              {formatINR(it.lineTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {order.notes && (
                      <div className="text-xs italic text-stone-500">Note: {order.notes}</div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      {canCancel ? (
                        <button
                          type="button"
                          onClick={() => handleCancel(order.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Clock className="h-3 w-3" />
                          <span>Cancel ({remainingCancel}s)</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-400">
                          {order.status === "CANCELLED"
                            ? order.cancelReason || "Cancelled"
                            : "Sent to Kitchen"}
                        </span>
                      )}

                      {order.status !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => {
                            onReorderRound(order);
                            setTab("cart");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reorder</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-stone-100 p-4 bg-stone-50/70 rounded-b-3xl">
          {tab === "cart" && cart.length > 0 ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handlePlace}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {submitting
                  ? MENU_COPY[lang].sending
                  : `${MENU_COPY[lang].placeOrder} • ${formatINR(estTotal)}`}
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-stone-500">Running Table Bill</div>
                <div className="text-base font-bold text-stone-900">{formatINR(session.total)}</div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-bold text-stone-800"
                >
                  + Add Items
                </button>
                {session.orders.some((o) => o.status !== "CANCELLED") && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBill();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-bold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {session.status === "PAID"
                        ? MENU_COPY[lang].viewReceipt
                        : MENU_COPY[lang].viewBillPay}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
