import { config } from "../config.js";
import { prisma } from "../db.js";
import { logActivity } from "./audit.js";
import { resolvePublicAppBaseUrl } from "./qr.js";

function formatMoney(n: number): string {
  return `₹${n.toFixed(2)}`;
}

/**
 * Normalizes a mobile / WhatsApp number to international digits (defaults 10-digit Indian numbers to 91...).
 */
export function normalizeWhatsappDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export function formatDisplayPhone(raw: string): string {
  const digits = normalizeWhatsappDigits(raw);
  if (!digits) return "";
  if (digits.startsWith("91") && digits.length === 12) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
}

export function buildWhatsAppBillPayload(params: {
  sessionId: string;
  invoiceNumber: string;
  restaurantName: string;
  restaurantSlug: string;
  tableToken: string;
  tableNumber: number;
  customerName: string;
  customerWhatsapp: string;
  subtotal: number;
  discountAmount: number;
  discountReason: string;
  taxRate: number;
  taxAmount: number;
  serviceCharge: number;
  tipAmount: number;
  total: number;
  paymentChannel: string;
  paymentRef: string;
  items: Array<{ quantity: number; itemNameSnapshot: string; lineTotal: number }>;
}) {
  const digits = normalizeWhatsappDigits(params.customerWhatsapp);
  const receiptUrl = `${resolvePublicAppBaseUrl()}/t/${params.restaurantSlug}/${
    params.tableToken
  }?sessionId=${params.sessionId}`;

  const lines: string[] = [
    `*${params.restaurantName}* — Digital GST Bill`,
    `Invoice: *${params.invoiceNumber}* | Table #${params.tableNumber}`,
    params.customerName ? `Guest: ${params.customerName}` : "",
    "--------------------------------",
    ...params.items.map(
      (it) => `• ${it.quantity}x ${it.itemNameSnapshot} — ${formatMoney(it.lineTotal)}`
    ),
    "--------------------------------",
    `Subtotal: ${formatMoney(params.subtotal)}`,
  ].filter(Boolean);

  if (params.discountAmount > 0) {
    lines.push(
      `Offer Savings${params.discountReason ? ` (${params.discountReason})` : ""}: -${formatMoney(
        params.discountAmount
      )}`
    );
  }
  if (params.taxAmount > 0) {
    lines.push(`GST (${params.taxRate}%): ${formatMoney(params.taxAmount)}`);
  }
  if (params.serviceCharge > 0) {
    lines.push(`Service Charge: ${formatMoney(params.serviceCharge)}`);
  }
  if (params.tipAmount > 0) {
    lines.push(`Staff Tip: ${formatMoney(params.tipAmount)}`);
  }

  lines.push(`*Total Paid: ${formatMoney(params.total)}*`);
  if (params.paymentChannel || params.paymentRef) {
    lines.push(
      `Payment: ${params.paymentChannel || "PAID"}${
        params.paymentRef ? ` (Ref: ${params.paymentRef})` : ""
      }`
    );
  }
  lines.push("");
  lines.push(`Digital Receipt: ${receiptUrl}`);
  lines.push(`Thank you for dining with ${params.restaurantName}!`);

  const message = lines.join("\n");
  const url = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : "";
  return { digits, message, url };
}

/**
 * Generates and dispatches the paid bill directly to the customer's WhatsApp number.
 * Uses Meta WhatsApp Cloud API if configured, and always stores direct wa.me dispatch URL for instant guest delivery.
 */
export async function dispatchWhatsAppBill(sessionId: string, opts?: { forceResend?: boolean }) {
  const session = await prisma.tableSession.findUnique({
    where: { id: sessionId },
    include: {
      restaurant: true,
      table: true,
      orders: {
        where: { status: { not: "CANCELLED" } },
        include: { items: true },
        orderBy: { createdAt: "asc" },
      },
      payments: {
        where: { status: "PAID" },
        orderBy: { paidAt: "desc" },
        take: 1,
      },
    },
  });

  if (!session || session.status !== "PAID" || !session.customerWhatsapp) {
    return null;
  }

  if (!opts?.forceResend && session.whatsappBillSentAt && session.whatsappBillUrl) {
    return {
      status: session.whatsappDispatchStatus,
      url: session.whatsappBillUrl,
      message: session.whatsappBillMessage,
      sentAt: session.whatsappBillSentAt,
    };
  }

  const paidPayment = session.payments[0];
  const payload = buildWhatsAppBillPayload({
    sessionId: session.id,
    invoiceNumber: `INV-${session.id.slice(-8).toUpperCase()}`,
    restaurantName: session.restaurant.name,
    restaurantSlug: session.restaurant.slug,
    tableToken: session.table.qrToken,
    tableNumber: session.table.number,
    customerName: session.customerName,
    customerWhatsapp: session.customerWhatsapp,
    subtotal: session.subtotal,
    discountAmount: session.discountAmount,
    discountReason: session.discountReason,
    taxRate: session.restaurant.taxRate,
    taxAmount: session.taxAmount,
    serviceCharge: session.serviceCharge,
    tipAmount: session.tipAmount,
    total: session.total,
    paymentChannel: paidPayment?.paymentChannel || paidPayment?.method || "PAID",
    paymentRef: paidPayment?.providerPaymentId || paidPayment?.providerOrderId || "",
    items: session.orders.flatMap((o) => o.items),
  });

  if (!payload.digits || !payload.url) {
    return null;
  }

  let dispatchStatus = "DISPATCHED";

  if (config.whatsappCloudToken && config.whatsappPhoneNumberId) {
    try {
      const apiRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          config.whatsappPhoneNumberId
        )}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.whatsappCloudToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: payload.digits,
            type: "text",
            text: {
              preview_url: true,
              body: payload.message,
            },
          }),
        }
      );
      if (apiRes.ok) {
        dispatchStatus = "SENT_API";
      } else {
        console.warn("[WhatsApp Cloud API] fallback to direct link:", await apiRes.text());
      }
    } catch (err) {
      console.warn("[WhatsApp Cloud API] request error, fallback to direct link:", err);
    }
  }

  const now = new Date();
  await prisma.tableSession.update({
    where: { id: session.id },
    data: {
      whatsappDispatchStatus: dispatchStatus,
      whatsappBillUrl: payload.url,
      whatsappBillMessage: payload.message,
      whatsappBillSentAt: now,
    },
  });

  await logActivity({
    restaurantId: session.restaurantId,
    userName: session.customerName || "Guest",
    action: "WHATSAPP_BILL_DISPATCHED",
    entityType: "TableSession",
    entityId: session.id,
    details: {
      tableNumber: session.table.number,
      whatsapp: payload.digits,
      dispatchStatus,
      total: session.total,
    },
  });

  return {
    status: dispatchStatus,
    url: payload.url,
    message: payload.message,
    sentAt: now,
  };
}
