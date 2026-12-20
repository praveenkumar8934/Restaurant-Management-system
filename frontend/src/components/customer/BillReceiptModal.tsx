"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  CreditCard,
  Banknote,
  CheckCircle2,
  Star,
  ExternalLink,
  Printer,
  AlertTriangle,
  RefreshCw,
  MessageCircle,
  Copy,
  Gift,
} from "lucide-react";
import { RestaurantInfo, TableSession } from "@/lib/types";
import { buildGoogleReviewUrl, formatINR, formatTime, safeJsonParse } from "@/lib/format";

interface BillReceiptModalProps {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantInfo;
  session: TableSession;
  onUpdateTip: (tipAmount: number) => Promise<void>;
  onPayOnline: (tipAmount: number) => Promise<void>;
  onPayCash: (tipAmount: number) => Promise<void>;
  onSubmitFeedback: (rating: number, comment: string, googleReviewClicked: boolean) => Promise<void>;
  onStartNewSession: () => Promise<void>;
  onOpenLogin?: () => void;
  onResendWhatsapp?: () => Promise<void>;
}

export function BillReceiptModal({
  open,
  onClose,
  restaurant,
  session,
  onUpdateTip,
  onPayOnline,
  onPayCash,
  onSubmitFeedback,
  onStartNewSession,
  onOpenLogin,
  onResendWhatsapp,
}: BillReceiptModalProps) {
  const [tipMode, setTipMode] = useState<"none" | "5" | "10" | "custom">("none");
  const [customTip, setCustomTip] = useState("");
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState<number>(session.feedbacks?.[0]?.rating || 0);
  const [comment, setComment] = useState<string>(session.feedbacks?.[0]?.comment || "");
  const [feedbackSaved, setFeedbackSaved] = useState<boolean>(Boolean(session.feedbacks?.length));
  const [errorMsg, setErrorMsg] = useState("");
  const [waCopied, setWaCopied] = useState(false);

  const isPaid = session.status === "PAID";

  useEffect(() => {
    if (!open || !isPaid || !session.whatsappBillUrl) return;
    if (session.whatsappDispatchStatus === "SENT_API") return;
    const key = `wa_auto_opened_${session.id}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
      window.open(session.whatsappBillUrl, "_blank", "noopener,noreferrer");
    } catch {
      // ignore popup / storage restrictions; prominent manual button remains visible
    }
  }, [open, isPaid, session.id, session.whatsappBillUrl, session.whatsappDispatchStatus]);

  if (!open) return null;
  const isCashPending = session.status === "PAYMENT_CASH_PENDING";
  const lastFailedPayment = session.payments.find((p) => p.status === "FAILED");
  const paidPayment = session.payments.find((p) => p.status === "PAID");

  const activeOrders = session.orders.filter((o) => o.status !== "CANCELLED");
  const allItems = activeOrders.flatMap((o) => o.items);

  const computedTip =
    tipMode === "5"
      ? Math.round(session.subtotal * 0.05)
      : tipMode === "10"
      ? Math.round(session.subtotal * 0.1)
      : tipMode === "custom"
      ? Math.max(0, Number(customTip) || 0)
      : 0;

  const effectiveTip = isPaid ? session.tipAmount : computedTip;
  const displayTotal = isPaid
    ? session.total
    : Math.max(
        0,
        session.subtotal - session.discountAmount + session.taxAmount + session.serviceCharge + effectiveTip
      );

  const cgst = Math.round((session.taxAmount / 2) * 100) / 100;
  const sgst = Math.round((session.taxAmount - cgst) * 100) / 100;

  const handleTipPreset = async (mode: "none" | "5" | "10" | "custom", val?: string) => {
    setTipMode(mode);
    if (val !== undefined) setCustomTip(val);
    const tip =
      mode === "5"
        ? Math.round(session.subtotal * 0.05)
        : mode === "10"
        ? Math.round(session.subtotal * 0.1)
        : mode === "custom"
        ? Math.max(0, Number(val ?? customTip) || 0)
        : 0;
    try {
      await onUpdateTip(tip);
    } catch {
      // Ignore transient tip errors
    }
  };

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg("");
    try {
      await fn();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const googleReviewUrl = buildGoogleReviewUrl(restaurant.googlePlaceId);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl space-y-5">
        <div className="flex items-center justify-between no-print">
          <div>
            <h2 className="text-xl font-bold text-stone-900">
              {isPaid ? "Digital GST Receipt" : `Table ${session.table?.number || ""} Bill`}
            </h2>
            <p className="text-xs text-stone-500">
              Invoice #{session.id.slice(-8).toUpperCase()} • Started {formatTime(session.startedAt)}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close bill and receipt"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-stone-700 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Paid Status Banner */}
        {isPaid && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold text-emerald-900">
                  Payment Confirmed ({paidPayment?.paymentChannel || paidPayment?.method || "PAID"})
                </div>
                <div className="text-xs text-emerald-700">
                  Thank you for dining at {restaurant.name}! Ref:{" "}
                  {paidPayment?.providerPaymentId || paidPayment?.providerOrderId || "CONFIRMED"}
                </div>
              </div>
            </div>

            {session.customerWhatsapp ? (
              <div className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-50 via-green-50 to-white p-4 space-y-3 no-print">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-xs">
                      <MessageCircle className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-sm font-extrabold text-emerald-950">
                        {session.whatsappDispatchStatus === "SENT_API"
                          ? "Bill Sent Directly to WhatsApp"
                          : "WhatsApp Bill Dispatched"}
                      </div>
                      <div className="text-xs text-emerald-800">
                        Recipient: <strong>{session.customerWhatsapp}</strong>
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white uppercase">
                    {session.whatsappDispatchStatus === "SENT_API" ? "Delivered" : "Ready"}
                  </span>
                </div>

                {session.whatsappBillMessage && (
                  <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-emerald-200 bg-white/90 p-3 font-sans text-[11px] leading-relaxed text-stone-700">
                    {session.whatsappBillMessage}
                  </pre>
                )}

                <div className="flex flex-wrap gap-2">
                  {session.whatsappBillUrl && (
                    <a
                      href={session.whatsappBillUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1FAF54] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#199446] transition"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Open Bill in WhatsApp</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {session.whatsappBillMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(session.whatsappBillMessage || "").then(() => {
                          setWaCopied(true);
                          setTimeout(() => setWaCopied(false), 2000);
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{waCopied ? "Copied ✓" : "Copy"}</span>
                    </button>
                  )}
                  {onResendWhatsapp && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(onResendWhatsapp)}
                      className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Resend</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              onOpenLogin && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 flex items-center justify-between gap-3 no-print">
                  <div className="flex items-center gap-2.5 text-xs text-amber-950">
                    <MessageCircle className="h-5 w-5 text-emerald-600 shrink-0" />
                    <span>Want this paid GST bill directly on WhatsApp?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLogin();
                    }}
                    className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Add WhatsApp
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {isCashPending && !isPaid && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 text-sm text-amber-900">
            <div className="font-bold">Cash Payment Requested</div>
            <p className="text-xs mt-1 text-amber-800">
              Our waiter has been notified to collect {formatINR(displayTotal)} at Table{" "}
              {session.table?.number}. You can still switch to Pay Online below if you prefer UPI.
            </p>
          </div>
        )}

        {lastFailedPayment && !isPaid && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 flex items-center gap-2.5 text-xs text-red-800">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            <span>
              Your previous online payment attempt did not complete. Please retry below or choose Cash.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Receipt Header (visible on print & screen) */}
        <div className="rounded-2xl border border-stone-200 bg-stone-50/60 p-4 space-y-3">
          <div className="text-center border-b border-dashed border-stone-300 pb-3">
            <div className="font-bold text-stone-900">{restaurant.name}</div>
            {restaurant.address && <div className="text-xs text-stone-500">{restaurant.address}</div>}
            <div className="text-[11px] text-stone-500 mt-0.5">
              GSTIN: {restaurant.gstNumber || "Pending"} • FSSAI: {restaurant.fssaiNumber || "Pending"}
            </div>
          </div>

          {/* Itemized Lines */}
          <div className="space-y-2 text-sm">
            {allItems.map((item) => {
              const addOns = safeJsonParse<Array<{ name: string; price: number }>>(
                item.addOnsJsonSnapshot,
                []
              );
              return (
                <div key={item.id} className="flex justify-between gap-2">
                  <div>
                    <div className="font-medium text-stone-900">
                      {item.quantity} × {item.itemNameSnapshot}
                    </div>
                    {(item.variantNameSnapshot || addOns.length > 0) && (
                      <div className="text-[11px] text-stone-500">
                        {[item.variantNameSnapshot, ...addOns.map((a) => `+ ${a.name}`)]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    )}
                  </div>
                  <div className="font-semibold text-stone-900 whitespace-nowrap">
                    {formatINR(item.lineTotal)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals */}
          <div className="border-t border-dashed border-stone-300 pt-3 space-y-1.5 text-xs text-stone-600">
            <div className="flex justify-between">
              <span>Item Subtotal</span>
              <span>{formatINR(session.subtotal)}</span>
            </div>
            {session.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Discount ({session.discountReason || "Applied"})</span>
                <span>−{formatINR(session.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>CGST ({restaurant.taxRate / 2}%)</span>
              <span>{formatINR(cgst)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST ({restaurant.taxRate / 2}%)</span>
              <span>{formatINR(sgst)}</span>
            </div>
            {session.serviceCharge > 0 && (
              <div className="flex justify-between">
                <span>Service Charge ({restaurant.serviceChargeRate}%)</span>
                <span>{formatINR(session.serviceCharge)}</span>
              </div>
            )}
            {effectiveTip > 0 && (
              <div className="flex justify-between text-orange-800 font-medium">
                <span>Staff Tip</span>
                <span>{formatINR(effectiveTip)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-stone-300 pt-2 text-base font-bold text-stone-950">
              <span>Grand Total</span>
              <span>{formatINR(displayTotal)}</span>
            </div>
          </div>
        </div>

        {/* Tip Selector (before payment) */}
        {!isPaid && allItems.length > 0 && (
          <div className="space-y-2 no-print">
            <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Add a Tip for the Team (Optional)
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[
                { key: "none" as const, label: "No Tip" },
                { key: "5" as const, label: `5% (${formatINR(Math.round(session.subtotal * 0.05))})` },
                { key: "10" as const, label: `10% (${formatINR(Math.round(session.subtotal * 0.1))})` },
                { key: "custom" as const, label: "Custom" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleTipPreset(opt.key)}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                    tipMode === opt.key
                      ? "border-orange-600 bg-orange-50 text-orange-900"
                      : "border-stone-200 text-stone-700 hover:border-stone-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {tipMode === "custom" && (
              <input
                type="number"
                min={0}
                value={customTip}
                onChange={(e) => handleTipPreset("custom", e.target.value)}
                placeholder="Enter custom tip amount in ₹"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-orange-600"
              />
            )}
          </div>
        )}

        {/* WhatsApp Delivery Notice before Payment */}
        {!isPaid && allItems.length > 0 && (
          <div className="no-print">
            {session.customerWhatsapp ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-900">
                <MessageCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  After payment, your GST bill will be sent directly to WhatsApp:{" "}
                  <strong>{session.customerWhatsapp}</strong>
                </span>
              </div>
            ) : (
              onOpenLogin && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
                  <span className="inline-flex items-center gap-2">
                    <Gift className="h-4 w-4 text-orange-600 shrink-0" />
                    Login to unlock offers &amp; get paid bill directly on WhatsApp
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLogin();
                    }}
                    className="shrink-0 rounded-lg bg-orange-700 px-3 py-1.5 font-bold text-white hover:bg-orange-800"
                  >
                    Login
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {/* Payment Buttons */}
        {!isPaid && allItems.length > 0 && (
          <div className="space-y-2.5 no-print">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction(() => onPayOnline(effectiveTip))}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-orange-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-50"
            >
              {lastFailedPayment ? <RefreshCw className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
              <span>
                {lastFailedPayment ? "Retry Pay Online" : "Pay Online (UPI / Card / NetBanking)"} •{" "}
                {formatINR(displayTotal)}
              </span>
            </button>

            <button
              type="button"
              disabled={busy || isCashPending}
              onClick={() => handleAction(() => onPayCash(effectiveTip))}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white px-5 py-3 text-sm font-bold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
            >
              <Banknote className="h-4 w-4" />
              <span>{isCashPending ? "Waiter Alerted for Cash Collection" : "Pay at Table (Cash)"}</span>
            </button>
          </div>
        )}

        {/* Post-payment: Print Receipt + Feedback & Google Review */}
        {isPaid && (
          <div className="space-y-4 no-print">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Printer className="h-4 w-4" />
                <span>Print / Save Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => handleAction(onStartNewSession)}
                className="rounded-xl bg-stone-100 px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
              >
                New Session
              </button>
            </div>

            {/* Feedback Routing (P1) + Always-visible Google Review (PRD Section 12) */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
              <div className="text-sm font-bold text-stone-900">How was your meal today?</div>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => {
                      setRating(star);
                      setFeedbackSaved(false);
                    }}
                    className="p-1 transition hover:scale-110"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`h-7 w-7 ${
                        star <= rating ? "fill-amber-400 text-amber-500" : "text-stone-300"
                      }`}
                    />
                  </button>
                ))}
              </div>

              {rating > 0 && rating <= 3 && !feedbackSaved && (
                <div className="space-y-2">
                  <p className="text-xs text-stone-700">
                    We want to make it right. Share private feedback directly with our manager:
                  </p>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    rows={2}
                    placeholder="What could we have done better?"
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-600"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleAction(async () => {
                        await onSubmitFeedback(rating, comment, false);
                        setFeedbackSaved(true);
                      })
                    }
                    className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800"
                  >
                    Send Feedback to Manager
                  </button>
                </div>
              )}

              {rating >= 4 && !feedbackSaved && (
                <div className="space-y-2">
                  <p className="text-xs text-stone-700">
                    Thrilled you enjoyed it! Would you share a quick review on Google?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={googleReviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        onSubmitFeedback(rating, comment || "Loved it!", true).catch(() => {});
                        setFeedbackSaved(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-orange-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-800"
                    >
                      <Star className="h-3.5 w-3.5 fill-white" />
                      <span>Rate Us on Google</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(async () => {
                          await onSubmitFeedback(rating, comment, false);
                          setFeedbackSaved(true);
                        })
                      }
                      className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700"
                    >
                      Save Rating Only
                    </button>
                  </div>
                </div>
              )}

              {feedbackSaved && (
                <div className="text-xs font-semibold text-emerald-700">
                  Thank you for your feedback!
                </div>
              )}

              {/* Direct Google review link always visible per Google Policy (PRD Section 12) */}
              <div className="pt-1 border-t border-amber-200/70">
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline"
                >
                  <span>Direct link: Open Google Reviews</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
