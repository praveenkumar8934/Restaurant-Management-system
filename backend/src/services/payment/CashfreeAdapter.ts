import crypto from "crypto";
import { config } from "../../config.js";
import {
  CreatePaymentOrderInput,
  CreatePaymentOrderResult,
  PaymentAdapter,
  WebhookVerificationResult,
} from "./PaymentAdapter.js";

/**
 * Cashfree Payments (RBI-Authorised Payment Aggregator) Adapter.
 * Uses Cashfree PG API when credentials are configured, or runs in
 * local Sandbox Simulation mode with identical HMAC-SHA256 webhook verification.
 */
export class CashfreeAdapter implements PaymentAdapter {
  readonly providerName = "CASHFREE";

  private get hasLiveCredentials(): boolean {
    return Boolean(config.cashfreeAppId && config.cashfreeSecretKey);
  }

  private get webhookSecret(): string {
    return config.cashfreeSecretKey || config.cashfreeWebhookSecret;
  }

  async createOrder(input: CreatePaymentOrderInput): Promise<CreatePaymentOrderResult> {
    if (this.hasLiveCredentials) {
      const baseUrl =
        config.cashfreeEnv === "production"
          ? "https://api.cashfree.com/pg/orders"
          : "https://sandbox.cashfree.com/pg/orders";

      const response = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-version": "2023-08-01",
          "x-client-id": config.cashfreeAppId,
          "x-client-secret": config.cashfreeSecretKey,
        },
        body: JSON.stringify({
          order_id: input.orderId,
          order_amount: Number(input.amount.toFixed(2)),
          order_currency: input.currency || "INR",
          customer_details: {
            customer_id: input.customerId,
            customer_phone: "9999999999",
          },
          order_meta: {
            return_url: input.returnUrl,
            notify_url: input.notifyUrl,
          },
          order_note: `${input.restaurantName} - Table ${input.tableNumber}`,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Cashfree order creation failed: ${response.status} ${errText}`);
      }

      const data = (await response.json()) as {
        cf_order_id?: string;
        order_id: string;
        payment_session_id: string;
      };

      const checkoutBase =
        config.cashfreeEnv === "production"
          ? "https://payments.cashfree.com/links"
          : "https://sandbox.cashfree.com/pg/view/sessions/checkout";

      return {
        provider: this.providerName,
        providerOrderId: data.order_id,
        paymentSessionId: data.payment_session_id,
        checkoutUrl: `${checkoutBase}?payment_session_id=${encodeURIComponent(data.payment_session_id)}`,
        isSandboxSimulated: false,
      };
    }

    // Local Sandbox Simulation Mode (before business KYC / bank account is ready)
    const sessionId = `cf_sandbox_sess_${crypto.randomBytes(12).toString("hex")}`;
    const checkoutUrl = `${input.returnUrl.split("?")[0].replace(/\/$/, "")}/pay-sandbox/${encodeURIComponent(
      input.orderId
    )}?session=${encodeURIComponent(sessionId)}`;

    return {
      provider: this.providerName,
      providerOrderId: input.orderId,
      paymentSessionId: sessionId,
      checkoutUrl,
      isSandboxSimulated: true,
    };
  }

  /**
   * Sign a Cashfree-compatible webhook payload (HMAC-SHA256 of timestamp + rawBody).
   */
  signWebhookPayload(timestamp: string, rawBody: string): string {
    const dataToSign = `${timestamp}${rawBody}`;
    return crypto
      .createHmac("sha256", this.webhookSecret)
      .update(dataToSign)
      .digest("base64");
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>
  ): WebhookVerificationResult {
    const bodyString = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
    const signatureHeader =
      (headers["x-webhook-signature"] as string) ||
      (headers["X-Webhook-Signature"] as string) ||
      "";
    const timestampHeader =
      (headers["x-webhook-timestamp"] as string) ||
      (headers["X-Webhook-Timestamp"] as string) ||
      "";

    if (!signatureHeader || !timestampHeader) {
      return {
        valid: false,
        providerOrderId: "",
        providerPaymentId: "",
        status: "FAILED",
        paymentChannel: "",
        amount: 0,
        rawPayload: bodyString,
      };
    }

    const expectedSignature = this.signWebhookPayload(timestampHeader, bodyString);
    const sigBuf = Buffer.from(signatureHeader);
    const expBuf = Buffer.from(expectedSignature);

    const isValid =
      sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

    if (!isValid) {
      return {
        valid: false,
        providerOrderId: "",
        providerPaymentId: "",
        status: "FAILED",
        paymentChannel: "",
        amount: 0,
        rawPayload: bodyString,
      };
    }

    const parsed = JSON.parse(bodyString) as {
      type?: string;
      data?: {
        order?: { order_id?: string; order_amount?: number };
        payment?: {
          cf_payment_id?: string;
          payment_status?: string;
          payment_amount?: number;
          payment_group?: string;
        };
      };
    };

    const rawStatus = parsed.data?.payment?.payment_status || "";
    let mappedStatus: "PAID" | "FAILED" | "PENDING" = "PENDING";
    if (rawStatus === "SUCCESS" || parsed.type === "PAYMENT_SUCCESS_WEBHOOK") {
      mappedStatus = "PAID";
    } else if (
      rawStatus === "FAILED" ||
      rawStatus === "USER_DROPPED" ||
      parsed.type === "PAYMENT_FAILED_WEBHOOK"
    ) {
      mappedStatus = "FAILED";
    }

    return {
      valid: true,
      providerOrderId: parsed.data?.order?.order_id || "",
      providerPaymentId: String(parsed.data?.payment?.cf_payment_id || ""),
      status: mappedStatus,
      paymentChannel: (parsed.data?.payment?.payment_group || "UPI").toUpperCase(),
      amount: Number(
        parsed.data?.payment?.payment_amount ?? parsed.data?.order?.order_amount ?? 0
      ),
      rawPayload: bodyString,
    };
  }
}
