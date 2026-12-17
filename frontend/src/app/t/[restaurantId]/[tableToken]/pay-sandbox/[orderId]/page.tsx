"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { ShieldCheck, Smartphone, CreditCard, Building2, Wallet, CheckCircle2, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";

interface OrderInfo {
  payment: {
    id: string;
    providerOrderId: string;
    amount: number;
    tipAmount: number;
    status: string;
    provider: string;
  };
  tableNumber: number;
  tableToken: string;
  restaurantName: string;
  restaurantSlug: string;
  sessionId: string;
}

export default function CashfreeSandboxCheckoutPage() {
  const params = useParams<{ restaurantId: string; tableToken: string; orderId: string }>();
  const router = useRouter();

  const [info, setInfo] = useState<OrderInfo | null>(null);
  const [channel, setChannel] = useState<"UPI" | "CARD" | "NETBANKING" | "WALLET">("UPI");
  const [upiApp, setUpiApp] = useState("GPay / PhonePe / Paytm");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<OrderInfo>(
      `/api/public/payments/order/${encodeURIComponent(params.orderId)}?tableToken=${encodeURIComponent(
        params.tableToken
      )}`
    )
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : "Order not found"));
  }, [params.orderId, params.tableToken]);

  const simulateOutcome = async (outcome: "SUCCESS" | "FAILED") => {
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch<{ redirectUrl: string }>("/api/public/payments/sandbox-complete", {
        method: "POST",
        body: JSON.stringify({
          tableToken: params.tableToken,
          providerOrderId: params.orderId,
          outcome,
          channel,
        }),
      });
      router.push(`${res.redirectUrl}&payment=done`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Simulation failed");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-bold">
              Cashfree Sandbox Gateway
            </div>
            <h1 className="text-lg font-bold mt-0.5">
              {info ? info.restaurantName : "Loading Merchant..."}
            </h1>
            {info && (
              <p className="text-xs text-slate-400">
                Table {info.tableNumber} • Order {info.payment.providerOrderId}
              </p>
            )}
          </div>
          <ShieldCheck className="h-8 w-8 text-emerald-400" />
        </div>

        <div className="p-5 space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          {info && (
            <>
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">Payable Amount</span>
                <span className="text-2xl font-extrabold text-slate-900">
                  {formatINR(info.payment.amount)}
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Select Payment Method
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "UPI" as const, label: "UPI (GPay / PhonePe)", icon: Smartphone },
                    { id: "CARD" as const, label: "Cards (Debit / Credit)", icon: CreditCard },
                    { id: "NETBANKING" as const, label: "Net Banking", icon: Building2 },
                    { id: "WALLET" as const, label: "Wallets", icon: Wallet },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChannel(m.id)}
                        className={`flex items-center gap-2 rounded-xl border p-3 text-left text-xs font-bold transition ${
                          channel === m.id
                            ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                            : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {channel === "UPI" && (
                <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">Choose UPI App</div>
                  <div className="flex flex-wrap gap-2">
                    {["Google Pay", "PhonePe", "Paytm", "BHIM UPI"].map((app) => (
                      <button
                        key={app}
                        type="button"
                        onClick={() => setUpiApp(app)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          upiApp === app
                            ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                            : "border-slate-200 text-slate-600"
                        }`}
                      >
                        {app}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900">
                <strong>Sandbox Webhook Verification:</strong> Clicking below triggers a genuine
                HMAC-SHA256 signed Cashfree webhook callback to the backend. The server never
                marks a bill paid from the browser alone.
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => simulateOutcome("SUCCESS")}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{busy ? "Processing Webhook..." : `Pay ${formatINR(info.payment.amount)} (${channel})`}</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => simulateOutcome("FAILED")}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-5 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Simulate Payment Failure / Retry Flow</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
