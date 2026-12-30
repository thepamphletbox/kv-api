import { createHmac } from 'crypto';
import { CashfreeGateway, cashfreeSignatureValid } from './cashfree.gateway';
import { cashfreeConfig } from './cashfree.config';

/** Cashfree gateway with fetch mocked: nothing leaves the process. */
type Call = { method: string; url: string; body: any; headers: Record<string, string> };

function mockFetch(responses: { status: number; body?: unknown }[]) {
  const calls: Call[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (url: any, init: any) => {
    calls.push({
      method: init.method,
      url: String(url),
      body: init.body ? JSON.parse(init.body) : undefined,
      headers: init.headers,
    });
    const r = responses.shift() ?? { status: 200, body: {} };
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status });
  });
  return calls;
}

const saved = { ...process.env };
let gw: CashfreeGateway;
beforeEach(() => {
  Object.assign(process.env, {
    CASHFREE_ENV: 'sandbox',
    CASHFREE_APP_ID: 'app',
    CASHFREE_SECRET_KEY: 'pg-secret',
    CASHFREE_PAYOUT_CLIENT_ID: 'po',
    CASHFREE_PAYOUT_CLIENT_SECRET: 'po-secret',
    CASHFREE_VERIFICATION_CLIENT_ID: 'vr',
    CASHFREE_VERIFICATION_CLIENT_SECRET: 'vr-secret',
  });
  gw = new CashfreeGateway(cashfreeConfig());
});
afterEach(() => {
  jest.restoreAllMocks();
  process.env = { ...saved };
});

const signed = (body: unknown, secret: string) => {
  const raw = Buffer.from(JSON.stringify(body));
  const ts = '1797250000';
  const sig = createHmac('sha256', secret)
    .update(ts + raw.toString())
    .digest('base64');
  return { raw, headers: { 'x-webhook-timestamp': ts, 'x-webhook-signature': sig } };
};

describe('orders', () => {
  it('creates an order in rupees with our payment id and returns the checkout session', async () => {
    const calls = mockFetch([{ status: 200, body: { order_id: 'pay-1', payment_session_id: 'sess_1' } }]);
    const o = await gw.createOrder(250000, 'pay-1', { id: 'u1', phoneE164: '+919876543210', email: null, name: 'A B' });
    expect(o).toEqual({ orderId: 'pay-1', sessionId: 'sess_1' });
    expect(calls[0].url).toBe('https://sandbox.cashfree.com/pg/orders');
    expect(calls[0].headers).toMatchObject({
      'x-client-id': 'app',
      'x-client-secret': 'pg-secret',
      'x-api-version': '2026-01-01',
    });
    expect(calls[0].body).toMatchObject({
      order_id: 'pay-1',
      order_amount: 2500,
      order_currency: 'INR',
      customer_details: { customer_id: 'u1', customer_phone: '9876543210', customer_name: 'A B' },
    });
  });

  it('resumes an existing order on 409, and fails with 503 when Cashfree is down', async () => {
    const calls = mockFetch([
      { status: 409, body: { code: 'order_already_exists' } },
      { status: 200, body: { order_id: 'pay-1', payment_session_id: 'sess_again' } },
      { status: 500, body: {} },
    ]);
    expect((await gw.createOrder(100, 'pay-1', { id: 'u', phoneE164: '+919000000001' })).sessionId).toBe('sess_again');
    expect(calls[1]).toMatchObject({ method: 'GET', url: 'https://sandbox.cashfree.com/pg/orders/pay-1' });
    await expect(gw.createOrder(100, 'pay-2', { id: 'u', phoneE164: '+919000000001' })).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('payment webhook', () => {
  const success = {
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: { order_id: 'pay-1' },
      payment: { cf_payment_id: 555, payment_status: 'SUCCESS', payment_group: 'upi' },
    },
  };

  it('accepts a valid signature and maps the event', () => {
    const { raw, headers } = signed(success, 'pg-secret');
    expect(gw.verifyWebhook(raw, headers)).toEqual({
      eventId: 'PAYMENT_SUCCESS_WEBHOOK:555',
      type: 'payment.captured',
      orderId: 'pay-1',
      paymentId: '555',
      method: 'upi',
      failureReason: undefined,
    });
  });

  it('maps a failure with its reason, ignores other event types, rejects a bad signature', () => {
    const failed = signed(
      {
        type: 'PAYMENT_FAILED_WEBHOOK',
        data: {
          order: { order_id: 'pay-1' },
          payment: { cf_payment_id: 9, error_details: { error_description: 'Bank declined' } },
        },
      },
      'pg-secret',
    );
    expect(gw.verifyWebhook(failed.raw, failed.headers)).toMatchObject({
      type: 'payment.failed',
      failureReason: 'Bank declined',
    });
    const refund = signed({ type: 'REFUND_STATUS_WEBHOOK', data: {} }, 'pg-secret');
    expect(gw.verifyWebhook(refund.raw, refund.headers)).toBeNull();
    const forged = signed(success, 'wrong-secret');
    expect(() => gw.verifyWebhook(forged.raw, forged.headers)).toThrow(/signature/);
    expect(cashfreeSignatureValid(Buffer.from('{}'), {}, 'pg-secret')).toBe(false);
  });
});

describe('refunds', () => {
  it('refunds by order id with a dash-free refund id, and reads back an existing one on 409', async () => {
    const calls = mockFetch([
      { status: 200, body: { cf_refund_id: 'cfr1', refund_status: 'PENDING' } },
      { status: 409, body: {} },
      { status: 200, body: { cf_refund_id: 'cfr2', refund_status: 'SUCCESS' } },
    ]);
    const args = { orderId: 'pay-1', gatewayPaymentId: '555', amountPaise: 12345, refundId: 'aaaa-bbbb' };
    expect(await gw.refund(args)).toEqual({ refundId: 'cfr1' });
    expect(calls[0]).toMatchObject({
      url: 'https://sandbox.cashfree.com/pg/orders/pay-1/refunds',
      body: { refund_amount: 123.45, refund_id: 'aaaabbbb' },
    });
    expect(await gw.refund(args)).toEqual({ refundId: 'cfr2' });
    expect(calls[2]).toMatchObject({
      method: 'GET',
      url: 'https://sandbox.cashfree.com/pg/orders/pay-1/refunds/aaaabbbb',
    });
  });

  it('a rejected refund throws, so the refund is marked FAILED', async () => {
    mockFetch([{ status: 200, body: { refund_status: 'REJECTED' } }]);
    await expect(gw.refund({ orderId: 'o', gatewayPaymentId: 'p', amountPaise: 100, refundId: 'r1' })).rejects.toThrow(
      /REJECTED/,
    );
  });
});

describe('payout accounts (penny-drop)', () => {
  it('bank: verifies with BAV, then registers a beneficiary; the ref carries the transfer mode', async () => {
    const calls = mockFetch([
      { status: 200, body: { account_status: 'VALID', name_match_result: 'GOOD_PARTIAL_MATCH' } },
      { status: 201, body: { beneficiary_status: 'VERIFIED' } },
    ]);
    const acct = await gw.createFundAccount(
      'coach-1',
      { method: 'BANK', accountNumber: '026291800001191', ifsc: 'yesb0000262', accountName: 'Ravi Kumar' },
      'Ravi',
    );
    expect(acct.verified).toBe(true);
    expect(acct.masked).toBe('XXXX1191');
    expect(acct.ref).toMatch(/^banktransfer:whistleup_[0-9a-f]{30}$/);
    expect(calls[0]).toMatchObject({
      url: 'https://sandbox.cashfree.com/verification/bank-account/sync',
      body: { bank_account: '026291800001191', ifsc: 'YESB0000262', name: 'Ravi Kumar' },
      headers: { 'x-client-id': 'vr' },
    });
    expect(calls[1]).toMatchObject({
      url: 'https://sandbox.cashfree.com/payout/beneficiary',
      body: { beneficiary_name: 'Ravi Kumar', beneficiary_instrument_details: { bank_ifsc: 'YESB0000262' } },
      headers: { 'x-client-id': 'po' },
    });
  });

  it('bank: a name mismatch or a bank failure (422) is not verified and registers nothing', async () => {
    const calls = mockFetch([
      { status: 200, body: { account_status: 'VALID', name_match_result: 'NO_MATCH' } },
      { status: 422, body: { code: 'failed_at_bank' } },
    ]);
    const t = { method: 'BANK' as const, accountNumber: '1234567890', ifsc: 'HDFC0000001', accountName: 'X' };
    expect((await gw.createFundAccount('c', t, 'X')).verified).toBe(false);
    expect((await gw.createFundAccount('c', t, 'X')).verified).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it('UPI: penny-drop with explicit consent, then a VPA beneficiary', async () => {
    const calls = mockFetch([
      { status: 200, body: { status: 'VALID' } },
      { status: 409, body: {} },
    ]);
    const acct = await gw.createFundAccount('c', { method: 'UPI', upiId: 'ravi@okaxis' }, 'Ravi K.');
    expect(acct).toMatchObject({ verified: true, masked: 'r•••@okaxis' });
    expect(acct.ref).toMatch(/^upi:whistleup_/);
    expect(calls[0]).toMatchObject({
      url: 'https://sandbox.cashfree.com/verification/upi/penny-drop',
      headers: { 'x-api-version': '2024-12-01' },
      body: { vpa: 'ravi@okaxis', user_consent: { obtained: true, type: 'EXPLICIT' } },
    });
    expect(calls[1].body).toMatchObject({
      beneficiary_name: 'Ravi K',
      beneficiary_instrument_details: { vpa: 'ravi@okaxis' },
    });
  });
});

describe('payouts', () => {
  const ref = 'upi:whistleup_abc';
  it('sends a transfer with our dash-free id, and keeps ambiguous outcomes in flight', async () => {
    const calls = mockFetch([{ status: 200, body: { status: 'RECEIVED' } }, { status: 409 }, { status: 502 }]);
    expect(await gw.payout(ref, 1050050, 'po-1-2')).toEqual({ payoutId: 'po12' });
    expect(calls[0]).toMatchObject({
      url: 'https://sandbox.cashfree.com/payout/transfers',
      body: {
        transfer_id: 'po12',
        transfer_amount: 10500.5,
        transfer_mode: 'upi',
        beneficiary_details: { beneficiary_id: 'whistleup_abc' },
      },
    });
    expect(await gw.payout(ref, 100, 'po-1-2')).toEqual({ payoutId: 'po12' });
    expect(await gw.payout(ref, 100, 'po-1-2')).toEqual({ payoutId: 'po12' });
  });

  it('a definite rejection throws (payout FAILED); a network error stays in flight', async () => {
    mockFetch([{ status: 400, body: { code: 'beneficiary_not_found' } }]);
    await expect(gw.payout(ref, 100, 'p')).rejects.toThrow(/rejected/);
    jest.restoreAllMocks();
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ETIMEDOUT'));
    expect(await gw.payout(ref, 100, 'p-9')).toEqual({ payoutId: 'p9' });
  });

  it('payout webhook: signed with the payout secret, mapped to ok / failed', () => {
    const ok = signed({ type: 'TRANSFER_SUCCESS', data: { transfer_id: 'po12' } }, 'po-secret');
    expect(gw.verifyPayoutWebhook(ok.raw, ok.headers)).toEqual({
      eventId: 'TRANSFER_SUCCESS:po12',
      payoutId: 'po12',
      ok: true,
      reason: undefined,
    });
    const rev = signed(
      { type: 'TRANSFER_REVERSED', data: { transfer_id: 'po12', status_description: 'Account closed' } },
      'po-secret',
    );
    expect(gw.verifyPayoutWebhook(rev.raw, rev.headers)).toMatchObject({ ok: false, reason: 'Account closed' });
    const pgSigned = signed({ type: 'TRANSFER_SUCCESS', data: { transfer_id: 'x' } }, 'pg-secret');
    expect(() => gw.verifyPayoutWebhook(pgSigned.raw, pgSigned.headers)).toThrow(/signature/);
  });
});

describe('UPI AutoPay', () => {
  it('is refused until the in-app mandate authorisation exists', async () => {
    expect(gw.supportsMandates).toBe(false);
    await expect(gw.createMandate()).rejects.toMatchObject({ status: 422 });
  });
});
