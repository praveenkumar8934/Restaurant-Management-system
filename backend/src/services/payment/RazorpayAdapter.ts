import {
  CreatePaymentOrderInput,
  CreatePaymentOrderResult,
  PaymentAdapter,
  WebhookVerificationResult,
} from "./PaymentAdapter.js";
import { CashfreeAdapter } from "./CashfreeAdapter.js";
import { config } from "../../config.js";

/**
 * Razorpay Fallback Adapter behind the unified PaymentAdapter boundary (PRD Section 11).
 * Switching PAYMENT_PROVIDER=razorpay routes checkout through this adapter without changing ordering flow.
 */
export class RazorpayAdapter implements PaymentAdapter {
  readonly providerName = "RAZORPAY";

  async createOrder(input: CreatePaymentOrderInput): Promise<CreatePaymentOrderResult> {
    return {
      provider: this.providerName,
      providerOrderId: input.orderId,
      paymentSessionId: `rzp_stub_${input.orderId}`,
      checkoutUrl: `${input.returnUrl.split("?")[0].replace(/\/$/, "")}/pay-sandbox/${encodeURIComponent(
        input.orderId
      )}?provider=razorpay`,
      isSandboxSimulated: true,
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>
  ): WebhookVerificationResult {
    // Delegate sandbox signature verification structure or implement x-razorpay-signature
    const cf = new CashfreeAdapter();
    return cf.verifyWebhookSignature(rawBody, headers);
  }
}

export function getPaymentAdapter(): PaymentAdapter {
  if (config.paymentProvider === "razorpay") {
    return new RazorpayAdapter();
  }
  return new CashfreeAdapter();
}
