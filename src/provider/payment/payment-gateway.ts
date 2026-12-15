export const PAYMENT_GATEWAY = Symbol('PaymentGateway');

export type PayoutTarget =
  { method: 'UPI'; upiId: string } | { method: 'BANK'; accountNumber: string; ifsc: string; accountName: string };

export interface FundAccount {
  /** Provider reference used for payouts. The full account number is never persisted by us. */
  ref: string;
  masked: string;
  /** Penny-drop (bank) or VPA check passed */
  verified: boolean;
}

export interface GatewayCustomer {
  id: string;
  phoneE164: string;
  email?: string | null;
  name?: string | null;
}

export interface GatewayOrder {
  orderId: string;
  /** Public key for a key-based checkout (mock); absent for session-based gateways */
  keyId?: string;
  /** Checkout session for session-based gateways (Cashfree payment_session_id) */
  sessionId?: string;
}

export interface MandateCharge {
  orderId: string;
  paymentId: string;
  status: 'captured' | 'failed';
  failureReason?: string;
}

/** A verified, provider-neutral payment webhook event. */
export interface GatewayEvent {
  /** Unique per delivery-worthy event: duplicates are dropped for 7 days */
  eventId: string;
  type: 'payment.captured' | 'payment.failed';
  orderId: string;
  paymentId: string;
  method?: string;
  failureReason?: string;
}

/** A verified, provider-neutral payout (transfer) webhook event. */
export interface PayoutEvent {
  eventId: string;
  /** The id `payout()` returned (stored as payouts.gateway_payout_id) */
  payoutId: string;
  ok: boolean;
  reason?: string;
}

export type WebhookHeaders = Record<string, string | string[] | undefined>;

/**
 * Payment gateway port. Live: Cashfree (src/provider/payment/cashfree). Tests and local dev:
 * MockPaymentGateway. Amounts are integer paise here; conversion to rupees happens in the adapter.
 */
export interface PaymentGateway {
  /** Stored as payments.gateway */
  readonly name: string;
  /** UPI AutoPay mandates available (US-PAY-02). False: enableAutopay is refused. */
  readonly supportsMandates: boolean;

  /** Verify the payout target (bank penny-drop or UPI VPA check) and register it for payouts. */
  createFundAccount(coachId: string, target: PayoutTarget, holderName: string): Promise<FundAccount>;
  /** Create (or, for the same receipt, return again) a checkout order for `amountPaise`. `receipt` is our payment id. */
  createOrder(amountPaise: number, receipt: string, customer: GatewayCustomer): Promise<GatewayOrder>;
  /** Verify the signature and parse. Throws 401 on a bad signature; null for event types we ignore. */
  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): GatewayEvent | null;

  /** UPI AutoPay mandate (US-PAY-02): max debit per cycle. */
  createMandate(enrolmentId: string, maxAmountPaise: number): Promise<{ mandateId: string }>;
  chargeMandate(mandateId: string, amountPaise: number, receipt: string): Promise<MandateCharge>;
  cancelMandate(mandateId: string): Promise<void>;

  /** Refund part or all of a captured payment. `refundId` is our refund id. */
  refund(r: { orderId: string; gatewayPaymentId: string; amountPaise: number; refundId: string }): Promise<{
    refundId: string;
  }>;

  /**
   * Send a payout. Throws only when the gateway definitely rejected it; an ambiguous outcome
   * (timeout, 5xx, duplicate id) returns the payout id so the webhook settles it. Never resend.
   */
  payout(fundAccountRef: string, amountPaise: number, receipt: string): Promise<{ payoutId: string }>;
  /** Verify and parse a payout webhook. Throws 401 on a bad signature; null for event types we ignore. */
  verifyPayoutWebhook(rawBody: Buffer, headers: WebhookHeaders): PayoutEvent | null;
}

/** Display form of a payout target: last 4 digits, or the first letter of the VPA name. */
export function maskPayout(t: PayoutTarget): string {
  if (t.method === 'BANK') return `XXXX${t.accountNumber.slice(-4)}`;
  const [name, handle] = t.upiId.split('@');
  return `${name.slice(0, 1)}${'•'.repeat(3)}@${handle}`;
}
