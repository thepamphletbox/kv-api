import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { contextLogger } from '../../../common/logger';
import { AppError } from '../../../common/problem';
import { HttpResult, request } from '../../http';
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
} from '../payment-gateway';
import { CashfreeConfig, cashfreeConfig } from './cashfree.config';

/**
 * Live payment gateway: Cashfree. Orders, webhook signature and payouts are ported from pb-api
 * (src/provider/payment/cashfree); refunds, bank account verification (BAV Sync V2), UPI penny-drop
 * and UPI payouts follow Cashfree's API reference.
 *
 * - Amounts are paise on the port, rupees on the wire: converted here and nowhere else.
 * - Our payment id is Cashfree's order_id, so payments.gateway_order_id is our own id.
 * - Never logged: phone numbers, account numbers, UPI ids, names, session ids, secrets.
 * - UPI AutoPay (Cashfree Subscriptions) needs a customer authorisation step in the app; until it is
 *   built, `supportsMandates` is false and enableAutopay is refused.
 */

/** JSON body of a webhook whose signature checked out */
function parseBody(rawBody: Buffer): any {
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Malformed JSON', 400);
  }
}

const PAYMENT_TYPES: Record<string, GatewayEvent['type']> = {
  PAYMENT_SUCCESS_WEBHOOK: 'payment.captured',
  PAYMENT_FAILED_WEBHOOK: 'payment.failed',
  PAYMENT_USER_DROPPED_WEBHOOK: 'payment.failed',
};
const PAYOUT_TYPES: Record<string, boolean> = {
  TRANSFER_SUCCESS: true,
  TRANSFER_ACKNOWLEDGED: true,
  TRANSFER_FAILED: false,
  TRANSFER_REJECTED: false,
  TRANSFER_REVERSED: false,
};

const header = (h: WebhookHeaders, name: string) => {
  const v = h[name];
  return Array.isArray(v) ? v[0] : v;
};
const rupees = (paise: number) => Math.round(paise) / 100;
/** Cashfree ids for refunds and transfers are alphanumeric: our UUIDs without the dashes */
const compact = (id: string) => id.replace(/-/g, '');
const ok = (r: HttpResult) => r.status >= 200 && r.status < 300;

/** base64(HMAC-SHA256(x-webhook-timestamp + rawBody, secret)) === x-webhook-signature (payments and payouts) */
export function cashfreeSignatureValid(rawBody: Buffer, headers: WebhookHeaders, secret: string): boolean {
  const timestamp = header(headers, 'x-webhook-timestamp');
  const signature = header(headers, 'x-webhook-signature');
  if (!rawBody?.length || !timestamp || !signature || !secret) return false;
  const expected = Buffer.from(
    createHmac('sha256', secret)
      .update(timestamp + rawBody.toString('utf8'))
      .digest('base64'),
  );
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export class CashfreeGateway implements PaymentGateway {
  readonly name = 'cashfree';
  readonly supportsMandates = false;
  private readonly log = contextLogger('Cashfree');

  constructor(private readonly cfg: CashfreeConfig = cashfreeConfig()) {}

  // ---------- HTTP ----------
  private pg(method: 'GET' | 'POST', path: string, body?: unknown) {
    return request(
      method,
      `${this.cfg.pgBaseUrl}${path}`,
      body,
      {
        'x-client-id': this.cfg.appId,
        'x-client-secret': this.cfg.secretKey,
        'x-api-version': this.cfg.apiVersion,
      },
      this.cfg.timeout,
    );
  }
  private payoutApi(method: 'GET' | 'POST', path: string, body?: unknown) {
    return request(
      method,
      `${this.cfg.payoutBaseUrl}${path}`,
      body,
      {
        'x-client-id': this.cfg.payoutClientId,
        'x-client-secret': this.cfg.payoutClientSecret,
        'x-api-version': this.cfg.payoutApiVersion,
      },
      this.cfg.timeout,
    );
  }
  private verification(path: string, body: unknown, apiVersion?: string) {
    return request(
      'POST',
      `${this.cfg.verificationBaseUrl}${path}`,
      body,
      {
        'x-client-id': this.cfg.verificationClientId,
        'x-client-secret': this.cfg.verificationClientSecret,
        ...(apiVersion ? { 'x-api-version': apiVersion } : {}),
      },
      this.cfg.timeout,
    );
  }
  private unavailable(action: string, r?: HttpResult, e?: unknown): AppError {
    this.log.error(`Cashfree ${action} failed`, {
      status: r?.status,
      code: r?.json?.code,
      type: r?.json?.type,
      error: e instanceof Error ? e.message : undefined,
    });
    return new AppError('PAYMENT_FAILED', 'The payment provider is not responding. Try again in a minute.', 503);
  }

  // ---------- orders ----------
  async createOrder(amountPaise: number, receipt: string, customer: GatewayCustomer): Promise<GatewayOrder> {
    const body = {
      order_id: receipt,
      order_amount: rupees(amountPaise),
      order_currency: 'INR',
      customer_details: {
        customer_id: customer.id,
        // Cashfree takes the 10-digit national number
        customer_phone: customer.phoneE164.replace(/^\+91/, ''),
        ...(customer.email ? { customer_email: customer.email } : {}),
        ...(customer.name ? { customer_name: customer.name } : {}),
      },
      order_meta: {
        ...(this.cfg.returnUrl ? { return_url: this.cfg.returnUrl } : {}),
        ...(this.cfg.notifyUrl ? { notify_url: this.cfg.notifyUrl } : {}),
      },
    };
    let r: HttpResult;
    try {
      r = await this.pg('POST', '/orders', body);
      // The same receipt again (a resumed checkout or a retry after a timeout): fetch the existing order
      if (r.status === 409) r = await this.pg('GET', `/orders/${encodeURIComponent(receipt)}`);
    } catch (e) {
      throw this.unavailable('create order', undefined, e);
    }
    if (!ok(r) || !r.json?.payment_session_id) throw this.unavailable('create order', r);
    return { orderId: r.json.order_id ?? receipt, sessionId: r.json.payment_session_id };
  }

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): GatewayEvent | null {
    if (!cashfreeSignatureValid(rawBody, headers, this.cfg.webhookSecret))
      throw new AppError('UNAUTHORIZED', 'Invalid webhook signature', 401);
    const b = parseBody(rawBody);
    const type = PAYMENT_TYPES[b?.type];
    if (!type) return null; // refunds, disputes, settlements: not handled here
    const orderId = b?.data?.order?.order_id;
    const p = b?.data?.payment;
    if (typeof orderId !== 'string' || p?.cf_payment_id === undefined) {
      this.log.warn('Cashfree payment webhook without order or payment', { type: b?.type });
      return null;
    }
    const paymentId = String(p.cf_payment_id);
    return {
      eventId: `${b.type}:${paymentId}`,
      type,
      orderId,
      paymentId,
      method: p.payment_group || undefined,
      failureReason:
        type === 'payment.failed'
          ? p.error_details?.error_description || b.data?.error_details?.error_description || p.payment_message
          : undefined,
    };
  }

  // ---------- refunds ----------
  async refund(r: { orderId: string; gatewayPaymentId: string; amountPaise: number; refundId: string }) {
    const refundId = compact(r.refundId);
    const path = `/orders/${encodeURIComponent(r.orderId)}/refunds`;
    let res: HttpResult;
    try {
      res = await this.pg('POST', path, {
        refund_amount: rupees(r.amountPaise),
        refund_id: refundId,
        refund_note: 'WhistleUp refund',
      });
      // Already created (a retry): read it back instead of refunding twice
      if (res.status === 409) res = await this.pg('GET', `${path}/${refundId}`);
    } catch (e) {
      throw this.unavailable('refund', undefined, e);
    }
    if (!ok(res)) throw this.unavailable('refund', res);
    if (['CANCELLED', 'REJECTED'].includes(res.json?.refund_status)) {
      this.log.error('Cashfree refused the refund', { status: res.json.refund_status });
      throw new Error(`Cashfree refund ${res.json.refund_status}`);
    }
    return { refundId: String(res.json?.cf_refund_id ?? refundId) };
  }

  // ---------- payout accounts (penny-drop) ----------
  async createFundAccount(coachId: string, t: PayoutTarget, holderName: string): Promise<FundAccount> {
    const key = t.method === 'UPI' ? t.upiId.toLowerCase() : `${t.accountNumber}:${t.ifsc.toUpperCase()}`;
    const beneficiaryId = `whistleup_${createHash('sha256').update(`${coachId}:${key}`).digest('hex').slice(0, 30)}`;
    const mode = t.method === 'UPI' ? 'upi' : 'banktransfer';
    const name = t.method === 'BANK' ? t.accountName : holderName;
    const verified =
      t.method === 'BANK' ? await this.verifyBank(t, name) : await this.verifyUpi(t, name, beneficiaryId);
    if (verified) await this.createBeneficiary(beneficiaryId, name, t);
    return { ref: `${mode}:${beneficiaryId}`, masked: maskPayout(t), verified };
  }

  /** Bank Account Verification Sync V2: a ₹1 penny-drop with the name at the bank */
  private async verifyBank(t: Extract<PayoutTarget, { method: 'BANK' }>, name: string): Promise<boolean> {
    let r: HttpResult;
    try {
      r = await this.verification('/bank-account/sync', {
        bank_account: t.accountNumber,
        ifsc: t.ifsc.toUpperCase(),
        name: cleanName(name),
      });
    } catch (e) {
      throw this.unavailable('bank verification', undefined, e);
    }
    if (r.status === 400)
      throw new AppError('VALIDATION_FAILED', 'Check the account number and IFSC', 422, [
        { field: 'accountNumber', message: 'not a valid account number and IFSC' },
      ]);
    // 422: the bank rejected or could not answer the penny-drop (e.g. failed_at_bank): not verified
    if (r.status === 422) {
      this.log.warn('bank penny-drop not verified', { code: r.json?.code });
      return false;
    }
    if (!ok(r)) throw this.unavailable('bank verification', r);
    return r.json?.account_status === 'VALID' && r.json?.name_match_result !== 'NO_MATCH';
  }

  /** UPI penny-drop: checks the VPA is live (explicit consent: the coach is entering it right now) */
  private async verifyUpi(t: Extract<PayoutTarget, { method: 'UPI' }>, name: string, beneficiaryId: string) {
    let r: HttpResult;
    try {
      r = await this.verification(
        '/upi/penny-drop',
        {
          verification_id: `${beneficiaryId.slice(0, 30)}_${Date.now()}`,
          vpa: t.upiId,
          name: cleanName(name),
          user_consent: {
            obtained: true,
            type: 'EXPLICIT',
            timestamp: new Date().toISOString(),
            purpose: 'Verify the UPI ID a coach gave to receive payouts',
          },
        },
        '2024-12-01',
      );
    } catch (e) {
      throw this.unavailable('UPI verification', undefined, e);
    }
    if (r.status === 400)
      throw new AppError('VALIDATION_FAILED', 'Check the UPI ID', 422, [
        { field: 'upiId', message: 'not a valid UPI ID' },
      ]);
    if (r.status === 422) {
      this.log.warn('UPI penny-drop not verified', { code: r.json?.code });
      return false;
    }
    if (!ok(r)) throw this.unavailable('UPI verification', r);
    return r.json?.status === 'VALID';
  }

  private async createBeneficiary(beneficiaryId: string, name: string, t: PayoutTarget) {
    let r: HttpResult;
    try {
      r = await this.payoutApi('POST', '/beneficiary', {
        beneficiary_id: beneficiaryId,
        beneficiary_name: cleanName(name, true) || 'WhistleUp Coach',
        beneficiary_instrument_details:
          t.method === 'UPI'
            ? { vpa: t.upiId }
            : { bank_account_number: t.accountNumber, bank_ifsc: t.ifsc.toUpperCase() },
      });
    } catch (e) {
      throw this.unavailable('create beneficiary', undefined, e);
    }
    // 409: the same coach and account were registered before
    if (!ok(r) && r.status !== 409) throw this.unavailable('create beneficiary', r);
  }

  // ---------- payouts ----------
  async payout(fundAccountRef: string, amountPaise: number, receipt: string) {
    const [mode, beneficiaryId] = fundAccountRef.split(':');
    if (!beneficiaryId || !['upi', 'banktransfer'].includes(mode)) throw new Error('Not a Cashfree payout account');
    const transferId = compact(receipt);
    let r: HttpResult;
    try {
      r = await this.payoutApi('POST', '/transfers', {
        transfer_id: transferId,
        transfer_amount: rupees(amountPaise),
        transfer_currency: 'INR',
        transfer_mode: mode,
        beneficiary_details: { beneficiary_id: beneficiaryId },
        transfer_remarks: 'WhistleUp payout',
      });
    } catch (e) {
      // No answer: the transfer may exist. Keep it in flight; the webhook settles it. Never resend.
      this.log.warn('Cashfree transfer outcome unknown', { error: (e as Error).message });
      return { payoutId: transferId };
    }
    // 409 (this transfer_id exists) or 5xx: same as no answer
    if (ok(r) || r.status === 409 || r.status >= 500) return { payoutId: transferId };
    this.log.error('Cashfree rejected the transfer', { status: r.status, code: r.json?.code });
    throw new Error(`Cashfree rejected the transfer (${r.status})`);
  }

  verifyPayoutWebhook(rawBody: Buffer, headers: WebhookHeaders): PayoutEvent | null {
    if (!cashfreeSignatureValid(rawBody, headers, this.cfg.payoutWebhookSecret))
      throw new AppError('UNAUTHORIZED', 'Invalid webhook signature', 401);
    const b = parseBody(rawBody);
    const okFlag = PAYOUT_TYPES[b?.type];
    const transferId = b?.data?.transfer_id;
    if (okFlag === undefined || typeof transferId !== 'string') return null;
    return {
      eventId: `${b.type}:${transferId}`,
      payoutId: transferId,
      ok: okFlag,
      reason: okFlag ? undefined : b.data.status_description || b.data.status_code || b.type,
    };
  }

  // ---------- UPI AutoPay: not yet (needs the in-app mandate authorisation) ----------
  private noMandates(): never {
    throw new AppError('VALIDATION_FAILED', 'UPI AutoPay is not available yet', 422, [
      { field: 'enableAutopay', message: 'not available yet' },
    ]);
  }
  async createMandate(): Promise<{ mandateId: string }> {
    return this.noMandates();
  }
  async chargeMandate(): Promise<MandateCharge> {
    return this.noMandates();
  }
  async cancelMandate(): Promise<void> {
    return this.noMandates();
  }
}

/** Cashfree name rules: letters and spaces for beneficiaries; letters, digits, space . - / & for verification. */
function cleanName(name: string, lettersOnly = false): string {
  const re = lettersOnly ? /[^A-Za-z ]+/g : /[^A-Za-z0-9 .\-/&]+/g;
  return name.replace(re, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}
