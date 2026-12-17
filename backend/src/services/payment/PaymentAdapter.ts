export interface CreatePaymentOrderInput {
  orderId: string;
  amount: number;
  currency?: string;
  customerId: string;
  returnUrl: string;
  notifyUrl: string;
  tableNumber: number;
  restaurantName: string;
}

export interface CreatePaymentOrderResult {
  provider: string;
  providerOrderId: string;
  paymentSessionId: string;
  checkoutUrl: string;
  isSandboxSimulated: boolean;
}

export interface WebhookVerificationResult {
  valid: boolean;
  providerOrderId: string;
  providerPaymentId: string;
  status: "PAID" | "FAILED" | "PENDING";
  paymentChannel: string;
  amount: number;
  rawPayload: string;
}

export interface PaymentAdapter {
  readonly providerName: string;
  createOrder(input: CreatePaymentOrderInput): Promise<CreatePaymentOrderResult>;
  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>
  ): WebhookVerificationResult;
}
