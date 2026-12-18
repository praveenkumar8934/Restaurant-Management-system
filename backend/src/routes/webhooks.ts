import { Router } from "express";
import { prisma } from "../db.js";
import { getPaymentAdapter } from "../services/payment/RazorpayAdapter.js";
import { emitSessionUpdated, emitTableUpdated } from "../socket.js";
import { logActivity } from "../services/audit.js";
import { dispatchWhatsAppBill } from "../services/whatsapp.js";

const router = Router();

export async function processVerifiedPaymentWebhook(params: {
  providerOrderId: string;
  providerPaymentId: string;
  status: "PAID" | "FAILED" | "PENDING";
  paymentChannel: string;
  rawPayload: string;
}) {
  const payment = await prisma.payment.findUnique({
    where: { providerOrderId: params.providerOrderId },
    include: { session: true },
  });

  if (!payment) {
    return { found: false as const };
  }

  // Idempotent if already PAID
  if (payment.status === "PAID") {
    return { found: true as const, payment, alreadyProcessed: true };
  }

  const now = new Date();
  const updatedPayment = await prisma.payment.update({
    where: { id: payment.id },
    data: {
      status: params.status,
      providerPaymentId: params.providerPaymentId || payment.providerPaymentId,
      gatewayRef: params.providerPaymentId || payment.gatewayRef,
      paymentChannel: params.paymentChannel || payment.paymentChannel,
      rawWebhookJson: params.rawPayload,
      paidAt: params.status === "PAID" ? now : payment.paidAt,
    },
  });

  if (params.status === "PAID") {
    await prisma.tableSession.update({
      where: { id: payment.sessionId },
      data: {
        status: "PAID",
        endedAt: now,
      },
    });

    await dispatchWhatsAppBill(payment.sessionId).catch((err) => {
      console.warn("[WhatsApp Dispatch] webhook error:", err);
    });

    const updatedSession = await prisma.tableSession.findUnique({
      where: { id: payment.sessionId },
      include: { table: true, payments: true, orders: { include: { items: true } } },
    });

    const updatedTable = await prisma.table.update({
      where: { id: payment.session.tableId },
      data: { status: "PAID" },
    });

    // Resolve any pending bill / cash requests for this session
    await prisma.serviceRequest.updateMany({
      where: {
        sessionId: payment.sessionId,
        type: { in: ["REQUEST_BILL", "CASH_PAYMENT"] },
        status: { not: "RESOLVED" },
      },
      data: { status: "RESOLVED", resolvedAt: now },
    });

    await logActivity({
      restaurantId: payment.restaurantId,
      userName: "Payment Webhook",
      action: "PAYMENT_CONFIRMED_ONLINE",
      entityType: "Payment",
      entityId: payment.id,
      details: {
        provider: payment.provider,
        channel: params.paymentChannel,
        amount: payment.amount,
        tableId: payment.session.tableId,
      },
    });

    emitSessionUpdated(payment.restaurantId, payment.sessionId, updatedSession);
    emitTableUpdated(payment.restaurantId, updatedTable);
  } else if (params.status === "FAILED") {
    const session = await prisma.tableSession.findUnique({
      where: { id: payment.sessionId },
      include: { table: true, payments: true, orders: { include: { items: true } } },
    });
    if (session) {
      emitSessionUpdated(payment.restaurantId, payment.sessionId, session);
    }
  }

  return { found: true as const, payment: updatedPayment, alreadyProcessed: false };
}

/**
 * Cashfree / Payment Gateway Server-Side Webhook Endpoint.
 * Verifies HMAC-SHA256 signature against raw request body; never trusts browser redirect alone.
 */
router.post("/cashfree", async (req, res) => {
  const adapter = getPaymentAdapter();
  const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body || {}));
  const verification = adapter.verifyWebhookSignature(rawBody, req.headers);

  if (!verification.valid) {
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  if (!verification.providerOrderId) {
    return res.status(400).json({ error: "Missing order_id in webhook payload" });
  }

  const result = await processVerifiedPaymentWebhook({
    providerOrderId: verification.providerOrderId,
    providerPaymentId: verification.providerPaymentId,
    status: verification.status,
    paymentChannel: verification.paymentChannel,
    rawPayload: verification.rawPayload,
  });

  if (!result.found) {
    return res.status(404).json({ error: "Payment order not found" });
  }

  return res.json({ received: true, status: result.payment.status });
});

export default router;
