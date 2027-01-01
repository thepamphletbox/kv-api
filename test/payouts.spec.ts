import { QueryTypes } from 'sequelize';
import { batchBody, createTestApp, login, makeAdmin, makeVenueCoach, TestCtx, verifyCoach } from './support/app';
import { expectContract, expectProblem } from './support/contract';
import { newId } from '../src/common/ids';
import { PAYMENT_GATEWAY } from '../src/provider/payment/payment-gateway';
import { PayoutsService } from '../src/modules/payments/payouts.service';
import { Batch, Coach, Enrolment, Notification, Payment, Payout, Refund } from '../src/models';

describe('payouts: weekly build (BR-39), commission (BR-37), approval, settlement webhook, statements', () => {
  let ctx: TestCtx;
  let n = 0;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    ctx.clock.unfreeze();
    await ctx.app.close();
  });
  const key = () => `po-key-${Date.now()}-${n++}`;
  const gw = () => ctx.app.get<any>(PAYMENT_GATEWAY);
  const svc = () => ctx.app.get(PayoutsService);
  const later = () => ctx.clock.freeze(new Date(Date.now() + 10 * 86_400_000)); // a later week: this week's payments are before its Monday cutoff

  async function coachWithPayment(opts: { verified?: boolean; fee?: number } = {}) {
    const coach = await makeVenueCoach(ctx);
    await verifyCoach(ctx, coach.coachId);
    await Coach.update(
      {
        police_verified: true,
        first_verified_at: new Date(Date.now() - 120 * 86_400_000),
        payout_verified: opts.verified ?? true,
        payout_ref: `fa_mock_${newId()}`,
        payout_method: 'UPI',
        payout_masked: 'ra***@upi',
      },
      { where: { id: coach.coachId } },
    );
    const batch = (
      await ctx
        .http()
        .post('/v1/batches')
        .set(coach.auth)
        .send(batchBody(coach.venueId, { minAge: 8, maxAge: 40, feePaise: opts.fee ?? 250000 }))
        .expect(201)
    ).body;
    const s = await login(ctx);
    const me = await ctx
      .http()
      .post('/v1/me/roles')
      .set(s.auth)
      .send({
        role: 'STUDENT',
        selfPlayer: { firstName: 'Sneha', lastName: 'Menon', dob: '1995-04-04', gender: 'FEMALE' },
      })
      .expect(201);
    const e = (
      await ctx
        .http()
        .post('/v1/enrolments')
        .set(s.auth)
        .set('Idempotency-Key', key())
        .send({ batchId: batch.id, playerId: me.body.players[0].id, plan: 'MONTHLY' })
        .expect(201)
    ).body;
    const o = (
      await ctx
        .http()
        .post('/v1/payments/orders')
        .set(s.auth)
        .set('Idempotency-Key', key())
        .send({ enrolmentId: e.id })
        .expect(201)
    ).body;
    await ctx.http().post(`/v1/_dev/payments/${o.paymentId}/succeed`).expect(200);
    return { coach, paymentId: o.paymentId as string, payer: s };
  }
  const payoutOf = (coachId: string) =>
    Payout.findOne({ where: { coach_id: coachId }, order: [['created_at', 'DESC']] });
  const sendWebhook = (body: any, sig?: string) => {
    const raw = JSON.stringify(body);
    return ctx
      .http()
      .post('/v1/webhooks/payouts')
      .set('Content-Type', 'application/json')
      .set('X-Signature', sig ?? gw().signWebhook(raw))
      .send(raw);
  };

  it('build: one payout per coach for payments up to Monday, net of commission, GST and refunds; idempotent; statement served', async () => {
    const { coach, paymentId } = await coachWithPayment();
    await Refund.create({
      id: newId(),
      payment_id: paymentId,
      computed_paise: 50000,
      approved_paise: 50000,
      status: 'PROCESSED',
    });
    ctx.clock.freeze(new Date('2020-01-01T06:00:00Z')); // a fixed Wednesday, so the result never depends on today's weekday
    expect(await svc().build({ coachId: coach.coachId })).toBe(0); // nothing is old enough yet: the payment is after that week's Monday cutoff
    later();
    try {
      expect(await svc().build({ coachId: coach.coachId })).toBe(1);
      const p = (await payoutOf(coach.coachId))!;
      expect(p).toMatchObject({
        status: 'PENDING',
        gross_paise: 250000,
        commission_paise: 25000,
        gst_on_commission_paise: 4500,
        refunds_paise: 50000,
        net_paise: 170500,
      });
      expect(await svc().build({ coachId: coach.coachId })).toBe(0); // already linked
      expect(
        await ctx.sequelize.query<any>('SELECT * FROM payout_items WHERE payout_id = $1::uuid', {
          bind: [p.id],
          type: QueryTypes.SELECT,
        }),
      ).toHaveLength(2);
      // coach sees it with a signed statement link
      const l = await ctx.http().get('/v1/coach/payouts').set(coach.auth).expect(200);
      expectContract(l, '/coach/payouts', 'get');
      const url = l.body.items[0].statementUrl as string;
      const pdf = await ctx
        .http()
        .get(url.replace(/^https?:\/\/[^/]+/, ''))
        .expect(200);
      expect(pdf.headers['content-type']).toMatch(/pdf/);
      expect(pdf.body.toString('latin1').startsWith('%PDF')).toBe(true);
      expectProblem(
        await ctx.http().get(url.replace(/^https?:\/\/[^/]+/, '').replace(/sig=.{4}/, 'sig=0000')),
        403,
        'FORBIDDEN',
      );
    } finally {
      ctx.clock.unfreeze();
    }
  });

  it('minimum payout rolls over; unverified payout account is skipped', async () => {
    const small = await coachWithPayment();
    const userId = (await Coach.findOne({ where: { id: small.coach.coachId }, rejectOnEmpty: true })).user_id;
    const enr = await Enrolment.findOne({
      where: { '$batches.coach_id$': small.coach.coachId },
      include: [{ model: Batch, as: 'batches', attributes: [] }],
    });
    await Payment.update({ amount_paise: 6000, commission_paise: 0 }, { where: { id: small.paymentId } });
    const mk = async (amount: number) =>
      Payment.create({
        id: newId(),
        payer_user_id: userId,
        purpose: 'ENROLMENT',
        enrolment_id: enr!.id,
        coach_id: small.coach.coachId,
        amount_paise: amount,
        status: 'CAPTURED',
        gateway: 'mock',
        idempotency_key: key(),
        captured_at: new Date(),
      });
    later();
    try {
      expect(await svc().build({ coachId: small.coach.coachId })).toBe(0); // Rs 60 < Rs 100: rolls over
      await Payment.update(
        { captured_at: new Date(Date.now() - 20 * 86_400_000) },
        { where: { coach_id: small.coach.coachId } },
      );
    } finally {
      ctx.clock.unfreeze();
    }
    await mk(7000);
    later();
    try {
      expect(await svc().build({ coachId: small.coach.coachId })).toBe(1);
      expect((await payoutOf(small.coach.coachId))!.net_paise).toBe(13000); // 6000 + 7000 rolled together, commission-free window not applied (stored 0)
    } finally {
      ctx.clock.unfreeze();
    }
    const unv = await coachWithPayment({ verified: false });
    later();
    try {
      expect(await svc().build({ coachId: unv.coach.coachId })).toBe(0);
    } finally {
      ctx.clock.unfreeze();
    }
  });

  it('admin approve -> gateway -> settlement webhook (idempotent, signed); failure and retry', async () => {
    const { coach } = await coachWithPayment();
    const admin = await makeAdmin(ctx);
    later();
    try {
      expect(await svc().build({ coachId: coach.coachId })).toBe(1);
    } finally {
      ctx.clock.unfreeze();
    }
    const p = (await payoutOf(coach.coachId))!;
    const list = await ctx.http().get('/v1/admin/payouts?status=PENDING&limit=50').set(admin.auth).expect(200);
    expectContract(list, '/admin/payouts', 'get');
    expect(list.body.items.find((x: any) => x.id === p.id)).toMatchObject({
      payeeName: 'Ravi Kumar',
      grossPaise: 250000,
      commissionPaise: 25000,
      status: 'PENDING',
      netPaise: p.net_paise,
    });
    expectProblem(await ctx.http().get('/v1/admin/payouts').set(coach.auth), 403, 'FORBIDDEN');
    expectProblem(await ctx.http().get('/v1/admin/payouts?status=NOPE').set(admin.auth), 400, 'VALIDATION_FAILED');
    expectProblem(
      await ctx
        .http()
        .post('/v1/admin/payouts/approve')
        .set(coach.auth)
        .send({ payoutIds: [p.id] }),
      403,
      'FORBIDDEN',
    );
    expectProblem(
      await ctx.http().post('/v1/admin/payouts/approve').set(admin.auth).send({ payoutIds: [] }),
      400,
      'VALIDATION_FAILED',
    );
    expectProblem(
      await ctx
        .http()
        .post('/v1/admin/payouts/approve')
        .set(admin.auth)
        .send({ payoutIds: [newId()] }),
      404,
      'NOT_FOUND',
    );
    const ok = await ctx
      .http()
      .post('/v1/admin/payouts/approve')
      .set(admin.auth)
      .send({ payoutIds: [p.id] })
      .expect(202);
    expectContract(ok, '/admin/payouts/approve', 'post');
    const proc = await Payout.findOne({ where: { id: p.id }, rejectOnEmpty: true });
    expect(proc.status).toBe('PROCESSING');
    expect(proc.gateway_payout_id).toMatch(/^pout_mock_/);
    expect(gw().payouts.some((x: any) => x.payoutId === proc.gateway_payout_id && x.amountPaise === p.net_paise)).toBe(
      true,
    );
    expectProblem(
      await ctx
        .http()
        .post('/v1/admin/payouts/approve')
        .set(admin.auth)
        .send({ payoutIds: [p.id] }),
      409,
      'CONFLICT',
    );
    // webhook: bad signature, unknown shape, failure, retry, success, duplicate
    const ev = (id: string, event: string) => ({
      id,
      event,
      payload: { payoutId: proc.gateway_payout_id, reason: 'declined' },
    });
    await sendWebhook(ev('e1', 'payout.failed'), 'deadbeef').expect(401);
    await sendWebhook({ id: 'e2', event: 'payout.weird', payload: {} }).expect(400);
    await sendWebhook(ev(`e-${key()}`, 'payout.failed')).expect(200);
    expect((await Payout.findOne({ where: { id: p.id }, rejectOnEmpty: true })).status).toBe('FAILED');
    await ctx
      .http()
      .post('/v1/admin/payouts/approve')
      .set(admin.auth)
      .send({ payoutIds: [p.id] })
      .expect(202); // retry
    expect((await Payout.findOne({ where: { id: p.id }, rejectOnEmpty: true })).status).toBe('PROCESSING');
    const evId = `e-${key()}`;
    await sendWebhook(ev(evId, 'payout.processed')).expect(200);
    const dup = await sendWebhook(ev(evId, 'payout.processed')).expect(200);
    expect(dup.body.duplicate).toBe(true);
    const paid = await Payout.findOne({ where: { id: p.id }, rejectOnEmpty: true });
    expect(paid.status).toBe('PAID');
    expect(paid.paid_at).not.toBeNull();
    expect((await ctx.http().get('/v1/coach/payouts').set(coach.auth)).body.items[0]).toMatchObject({ status: 'PAID' });
    expect(
      await Notification.count({
        where: {
          user_id: (await Coach.findOne({ where: { id: coach.coachId }, rejectOnEmpty: true })).user_id,
          event: 'PAYOUT_SENT',
        },
      }),
    ).toBe(1);
    // dev route drives the same path for a gateway failure on approve (mock refuses 'payoutfail' accounts)
    const bad = await coachWithPayment();
    await Coach.update({ payout_ref: 'fa_payoutfail_1' }, { where: { id: bad.coach.coachId } });
    later();
    try {
      await svc().build({ coachId: bad.coach.coachId });
    } finally {
      ctx.clock.unfreeze();
    }
    const bp = (await payoutOf(bad.coach.coachId))!;
    await ctx
      .http()
      .post('/v1/admin/payouts/approve')
      .set(admin.auth)
      .send({ payoutIds: [bp.id] })
      .expect(202);
    expect((await Payout.findOne({ where: { id: bp.id }, rejectOnEmpty: true })).status).toBe('FAILED');
  });
});
