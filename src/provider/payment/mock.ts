import { Injectable } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { AppError } from '../../common/problem';
import {
  FundAccount,
  GatewayCustomer,
  GatewayEvent,
  GatewayOrder,
  MandateCharge,
  maskPayout,
  PaymentGateway,
  PayoutEvent,
  PayoutTarget,
  WebhookHeaders,
} from './payment-gateway';

export { maskPayout };

const header = (h: WebhookHeaders, name: string) => {
  const v = h[name];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Deterministic mock gateway: tests (ADAPTER_MODE=mock, forced by test/support/env.ts) and local dev.
 * Penny-drop passes unless the UPI id / account name contains "invalid". Webhooks are HMAC-SHA256
 * (hex) of the raw body in `x-signature`; the /_dev routes sign them with `signWebhook`.
 */
@Injectable()
export class MockPaymentGateway implements PaymentGateway {
  readonly name = 'mock';
  readonly supportsMandates = true;

  async createFundAccount(coachId: string, t: PayoutTarget): Promise<FundAccount> {
    const key = t.method === 'UPI' ? t.upiId : `${t.accountNumber}:${t.ifsc}`;
    const ref = `fa_mock_${createHash('sha256').update(`${coachId}:${key}`).digest('hex').slice(0, 14)}`;
    const bad = (t.method === 'UPI' ? t.upiId : t.accountName).toLowerCase().includes('invalid');
    return { ref, masked: maskPayout(t), verified: !bad };
  }

  /** Test/dev switches: mandate ids listed here fail their next charge; gateway payment ids containing 'refundfail' cannot be refunded. */
  readonly failingMandates = new Set<string>();
  readonly refunded: { gatewayPaymentId: string; amountPaise: number }[] = [];
  readonly cancelledMandates: string[] = [];
  async createMandate(enrolmentId: string, maxAmountPaise: number) {
    return {
      mandateId: `mandate_mock_${createHash('sha256').update(`${enrolmentId}:${maxAmountPaise}`).digest('hex').slice(0, 14)}`,
    };
  }
  async chargeMandate(mandateId: string, amountPaise: number, receipt: string): Promise<MandateCharge> {
    const h = createHash('sha256').update(`${mandateId}:${receipt}:${amountPaise}`).digest('hex').slice(0, 14);
    const base = { orderId: `order_mock_${h}`, paymentId: `pay_mock_${h}` };
    return this.failingMandates.has(mandateId)
      ? { ...base, status: 'failed', failureReason: 'Mandate debit declined (mock)' }
      : { ...base, status: 'captured' };
  }
  readonly payouts: { fundAccountRef: string; amountPaise: number; payoutId: string }[] = [];
  async payout(fundAccountRef: string, amountPaise: number, receipt: string) {
    if (fundAccountRef.includes('payoutfail')) throw new Error('Gateway refused the payout (mock)');
    const payoutId = `pout_mock_${createHash('sha256').update(`${fundAccountRef}:${receipt}:${amountPaise}`).digest('hex').slice(0, 14)}`;
    this.payouts.push({ fundAccountRef, amountPaise, payoutId });
    return { payoutId };
  }
  async cancelMandate(mandateId: string) {
    this.cancelledMandates.push(mandateId);
  }
  async refund(r: { orderId: string; gatewayPaymentId: string; amountPaise: number; refundId: string }) {
    if (r.gatewayPaymentId.includes('refundfail')) throw new Error('Gateway refused the refund (mock)');
    this.refunded.push({ gatewayPaymentId: r.gatewayPaymentId, amountPaise: r.amountPaise });
    return {
      refundId: `rfnd_mock_${createHash('sha256').update(`${r.gatewayPaymentId}:${r.refundId}:${r.amountPaise}`).digest('hex').slice(0, 14)}`,
    };
  }
  private get secret() {
    return process.env.PAYMENT_WEBHOOK_SECRET ?? 'mock-payment-secret';
  }
  async createOrder(amountPaise: number, receipt: string, _customer?: GatewayCustomer): Promise<GatewayOrder> {
    return {
      orderId: `order_mock_${createHash('sha256').update(`${receipt}:${amountPaise}`).digest('hex').slice(0, 14)}`,
      keyId: process.env.PAYMENT_KEY_ID ?? 'rzp_test_mockkey',
    };
  }

  /** Signature for a mock webhook body (x-signature header). Used by the /_dev routes and tests. */
  signWebhook(rawBody: Buffer | string): string {
    return createHmac('sha256', this.secret).update(rawBody).digest('hex');
  }
  private verifySignature(rawBody: Buffer, headers: WebhookHeaders) {
    const expected = Buffer.from(this.signWebhook(rawBody), 'hex');
    const given = Buffer.from(header(headers, 'x-signature') ?? '', 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      throw new AppError('UNAUTHORIZED', 'Invalid webhook signature', 401);
    try {
      return JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Malformed JSON', 400);
    }
  }

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): GatewayEvent {
    const b = this.verifySignature(rawBody, headers);
    const p = b?.payload ?? {};
    if (
      typeof b?.id !== 'string' ||
      !['payment.captured', 'payment.failed'].includes(b?.event) ||
      typeof p.orderId !== 'string'
    )
      throw new AppError('VALIDATION_FAILED', 'Unsupported event', 400);
    return {
      eventId: b.id,
      type: b.event,
      orderId: p.orderId,
      paymentId: String(p.paymentId ?? `pay_mock_${b.id}`),
      method: p.method,
      failureReason: p.reason,
    };
  }

  /** Mock payout webhook: { id, event: payout.processed | payout.failed, payload: { payoutId, reason? } } */
  verifyPayoutWebhook(rawBody: Buffer, headers: WebhookHeaders): PayoutEvent {
    const b = this.verifySignature(rawBody, headers);
    if (
      typeof b?.id !== 'string' ||
      !['payout.processed', 'payout.failed'].includes(b?.event) ||
      typeof b?.payload?.payoutId !== 'string'
    )
      throw new AppError('VALIDATION_FAILED', 'Unsupported event', 400);
    return {
      eventId: b.id,
      payoutId: b.payload.payoutId,
      ok: b.event === 'payout.processed',
      reason: b.payload.reason,
    };
  }
}
