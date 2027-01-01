import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { PAYMENT_GATEWAY, PaymentGateway, WebhookHeaders } from '../../provider/payment/payment-gateway';
import { MockPaymentGateway } from '../../provider/payment/mock';
import { contextLogger } from '../../common/logger';
import { AppConfig } from '../../common/app-config.service';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { buildPage, PageParams } from '../../common/pagination';
import { AppError } from '../../common/problem';
import { RedisService } from '../../common/redis.service';
import { parse } from '../../common/validation';
import { computePayout, cutoffMonday, meetsMinimum } from '../../domain/payouts';
import { addDays, istDateOf, isoWeekday, istToUtc } from '../../domain/time';
import { NotificationsService } from '../notifications/notifications.service';
import { simplePdf } from './pdf';
import { statementLink, statementLinkValid } from './statement-link';
import { Academy, AuditLog, Coach, Payout } from '../../models';

const approveSchema = z.object({ payoutIds: z.array(z.string().uuid()).min(1).max(500) });
const rs = (n: number) =>
  `Rs ${(n / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const payoutDto = (r: any, now: Date, payeeName?: string) => ({
  id: r.id,
  periodStart: r.period_start.toISOString().slice(0, 10),
  periodEnd: r.period_end.toISOString().slice(0, 10),
  netPaise: r.net_paise,
  status: r.status,
  scheduledFor: r.scheduled_for.toISOString().slice(0, 10),
  paidAt: r.paid_at ? r.paid_at.toISOString() : null,
  statementUrl: r.statement_key ? statementLink(r.id, now.getTime()) : null,
  ...(payeeName !== undefined
    ? {
        payeeName,
        grossPaise: r.gross_paise,
        commissionPaise: r.commission_paise,
        gstOnCommissionPaise: r.gst_on_commission_paise,
        refundsPaise: r.refunds_paise,
      }
    : {}),
});

/** BR-39 weekly payouts: build (Friday 06:00 IST), admin approval, gateway transfer, settlement webhook, statement PDF. */
@Injectable()
export class PayoutsService {
  constructor(
    @InjectModel(Academy) private readonly academyModel: typeof Academy,
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(Payout) private readonly payoutModel: typeof Payout,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
    private readonly redis: RedisService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  // ---------- build ----------
  async build(opts: { coachId?: string } = {}) {
    const now = this.clock.now();
    const today = istDateOf(now);
    const monday = cutoffMonday(today, isoWeekday(today), addDays);
    const cutoff = istToUtc(addDays(monday, 1), '00:00'); // payments captured before Tuesday 00:00 IST = up to Monday 23:59
    const [pct, gstPct, minPaise] = await Promise.all([
      this.config.get<number>('COMMISSION_PCT', 10),
      this.config.get<number>('GST_ON_COMMISSION_PCT', 18),
      this.config.get<number>('PAYOUT_MIN_PAISE', 10000),
    ]);
    const coachFilter = opts.coachId ?? null;
    const pays = await this.sequelize.query<{
      id: string;
      coach_id: string;
      amount_paise: number;
      commission_paise: number;
      captured_at: Date;
    }>(
      `
      SELECT p.id::text, p.coach_id::text, p.amount_paise, p.commission_paise, p.captured_at FROM payments p
      WHERE p.captured_at IS NOT NULL AND p.captured_at < $1 AND ($2::uuid IS NULL OR p.coach_id = $3::uuid)
        AND NOT EXISTS (SELECT 1 FROM payout_items i WHERE i.payment_id = p.id)`,
      { bind: [cutoff, coachFilter, coachFilter], type: QueryTypes.SELECT },
    );
    const refs = await this.sequelize.query<{ id: string; coach_id: string; approved_paise: number }>(
      `
      SELECT r.id::text, p.coach_id::text, r.approved_paise FROM refunds r JOIN payments p ON p.id = r.payment_id
      WHERE r.status = 'PROCESSED' AND r.approved_paise > 0 AND r.updated_at < $1 AND ($2::uuid IS NULL OR p.coach_id = $3::uuid)
        AND NOT EXISTS (SELECT 1 FROM payout_items i WHERE i.refund_id = r.id)`,
      { bind: [cutoff, coachFilter, coachFilter], type: QueryTypes.SELECT },
    );
    const coachIds = [...new Set([...pays.map((p) => p.coach_id), ...refs.map((r) => r.coach_id)])];
    const coaches = await this.coachModel.findAll({
      where: { id: { [Op.in]: coachIds } },
      include: [{ model: Academy, as: 'academies' }],
    });
    // payee = the academy when it takes payouts for its coaches (BE-42), else the coach
    const payeeOf = (coachId: string) => {
      const c = coaches.find((x) => x.id === coachId)!;
      return c.academies?.payout_to_academy
        ? { academyId: c.academy_id!, coachId: null as string | null }
        : { academyId: null as string | null, coachId };
    };
    const groups = new Map<
      string,
      { academyId: string | null; coachId: string | null; pays: typeof pays; refs: typeof refs }
    >();
    const keyOf = (cid: string) => {
      const p = payeeOf(cid);
      return p.academyId ? `A:${p.academyId}` : `C:${p.coachId}`;
    };
    for (const p of pays) {
      const k = keyOf(p.coach_id);
      const g = groups.get(k) ?? { ...payeeOf(p.coach_id), pays: [], refs: [] };
      g.pays.push(p);
      groups.set(k, g);
    }
    for (const r of refs) {
      const k = keyOf(r.coach_id);
      const g = groups.get(k) ?? { ...payeeOf(r.coach_id), pays: [], refs: [] };
      g.refs.push(r);
      groups.set(k, g);
    }
    let created = 0;
    for (const g of groups.values()) {
      // payout account must be verified (coach, or any verified coach of the academy)
      const members = g.academyId
        ? coaches.filter((c) => c.academy_id === g.academyId)
        : coaches.filter((c) => c.id === g.coachId);
      if (!members.some((m) => m.payout_verified && m.payout_ref)) continue;
      const m = computePayout({
        capturedPaise: g.pays.map((p) => p.amount_paise),
        commissionPaise: g.pays.map((p) => p.commission_paise),
        refundsPaise: g.refs.map((r) => r.approved_paise),
        commissionPct: pct,
        gstOnCommissionPct: gstPct,
      });
      if (!meetsMinimum(m.netPaise, minPaise)) continue; // rolls over: items stay unlinked
      const id = newId();
      const first = g.pays.length
        ? istDateOf(new Date(Math.min(...g.pays.map((p) => p.captured_at.getTime()))))
        : monday;
      await this.sequelize.transaction(async (tx) => {
        await this.payoutModel.create(
          {
            id,
            coach_id: g.coachId,
            academy_id: g.academyId,
            period_start: new Date(`${first}T00:00:00Z`),
            period_end: new Date(`${monday}T00:00:00Z`),
            gross_paise: m.grossPaise,
            commission_paise: m.commissionPaise,
            gst_on_commission_paise: m.gstOnCommissionPaise,
            refunds_paise: m.refundsPaise,
            net_paise: m.netPaise,
            status: 'PENDING',
            statement_key: `statements/${id}.pdf`,
            scheduled_for: new Date(`${today}T00:00:00Z`),
            created_at: now,
          },
          { transaction: tx },
        );
        for (const p of g.pays)
          await this.sequelize.query(
            'INSERT INTO payout_items (payout_id, payment_id, amount_paise) VALUES ($1::uuid, $2::uuid, $3)',
            { bind: [id, p.id, p.amount_paise], transaction: tx },
          );
        for (const r of g.refs)
          await this.sequelize.query(
            'INSERT INTO payout_items (payout_id, refund_id, amount_paise) VALUES ($1::uuid, $2::uuid, $3)',
            { bind: [id, r.id, -r.approved_paise], transaction: tx },
          );
      });
      created++;
    }
    return created;
  }

  // ---------- admin ----------
  private async names(rows: any[]) {
    const coachIds = rows.map((r) => r.coach_id).filter(Boolean);
    const acIds = rows.map((r) => r.academy_id).filter(Boolean);
    const [cs, as] = await Promise.all([
      this.coachModel.findAll({ attributes: ['id', 'display_name'], where: { id: { [Op.in]: coachIds } } }),
      this.academyModel.findAll({ attributes: ['id', 'name'], where: { id: { [Op.in]: acIds } } }),
    ]);
    return (r: any) =>
      (r.academy_id
        ? as.find((a) => a.id === r.academy_id)?.name
        : cs.find((c) => c.id === r.coach_id)?.display_name) ?? '';
  }

  async adminList(q: Record<string, any>, page: PageParams) {
    if (q.status && !['PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(q.status))
      throw new AppError('VALIDATION_FAILED', 'Invalid status', 400, [{ field: 'status', message: 'unknown status' }]);
    if (q.scheduledFor && !/^\d{4}-\d{2}-\d{2}$/.test(q.scheduledFor))
      throw new AppError('VALIDATION_FAILED', 'Invalid date', 400, [{ field: 'scheduledFor', message: 'YYYY-MM-DD' }]);
    const c = page.cursor;
    const rows = await this.payoutModel.findAll({
      where: {
        ...(q.status ? { status: q.status } : {}),
        ...(q.scheduledFor ? { scheduled_for: new Date(`${q.scheduledFor}T00:00:00Z`) } : {}),
        ...(c
          ? {
              [Op.or]: [
                { scheduled_for: { [Op.lt]: new Date(c.d) } },
                { scheduled_for: new Date(c.d), id: { [Op.lt]: c.id } },
              ],
            }
          : {}),
      },
      order: [
        ['scheduled_for', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: page.limit + 1,
    });
    const p = buildPage(rows, page.limit, (r) => ({ d: r.scheduled_for.toISOString(), id: r.id }));
    const name = await this.names(p.items);
    const now = this.clock.now();
    return { items: p.items.map((r) => payoutDto(r, now, name(r))), nextCursor: p.nextCursor };
  }

  /** PENDING (or FAILED, as a retry) payouts go to the gateway and wait in PROCESSING for the settlement webhook */
  async approve(admin: AuthUser, raw: unknown) {
    const { payoutIds } = parse(approveSchema, raw);
    const rows = await this.payoutModel.findAll({ where: { id: { [Op.in]: payoutIds } } });
    if (rows.length !== new Set(payoutIds).size) throw new AppError('NOT_FOUND', 'Some payouts do not exist', 404);
    const bad = rows.filter((r) => !['PENDING', 'FAILED'].includes(r.status));
    if (bad.length)
      throw new AppError(
        'CONFLICT',
        `Only PENDING or FAILED payouts can be approved (${bad.map((b) => b.id).join(', ')})`,
        409,
      );
    const now = this.clock.now();
    let sent = 0;
    let failed = 0;
    for (const r of rows) {
      const coach = await this.coachModel.findOne({
        where: r.academy_id
          ? { academy_id: r.academy_id, payout_verified: true, payout_ref: { [Op.ne]: null } }
          : { id: r.coach_id!, payout_verified: true, payout_ref: { [Op.ne]: null } },
      });
      if (!coach)
        throw new AppError('VALIDATION_FAILED', 'Payout account is not verified', 422, [
          { field: 'payoutIds', message: `${r.id}: no verified payout account` },
        ]);
      await this.payoutModel.update({ status: 'APPROVED' }, { where: { id: r.id } });
      try {
        const out = await this.gateway.payout(coach.payout_ref!, r.net_paise, r.id);
        await this.payoutModel.update(
          { status: 'PROCESSING', gateway_payout_id: out.payoutId },
          { where: { id: r.id } },
        );
        sent++;
      } catch {
        await this.payoutModel.update({ status: 'FAILED' }, { where: { id: r.id } });
        failed++;
      }
      await this.auditLogModel.create({
        actor_user_id: admin.id,
        action: 'PAYOUT_APPROVED',
        entity_type: 'payout',
        entity_id: r.id,
        after: { netPaise: r.net_paise } as any,
        created_at: now,
      });
    }
    return { sent, failed };
  }

  // ---------- settlement webhook ----------
  async handleWebhook(raw: Buffer, headers: WebhookHeaders) {
    const ev = this.gateway.verifyPayoutWebhook(raw, headers);
    if (!ev) return { ok: true }; // an event type we don't act on
    if ((await this.redis.client.set(`wh:payout:${ev.eventId}`, '1', 'EX', 7 * 86400, 'NX')) !== 'OK')
      return { ok: true, duplicate: true };
    try {
      await this.settle(ev.payoutId, ev.ok, ev.reason);
    } catch (e) {
      await this.redis.client.del(`wh:payout:${ev.eventId}`);
      throw e;
    }
    return { ok: true };
  }

  private async settle(gatewayPayoutId: string, ok: boolean, reason?: string) {
    const p = await this.payoutModel.findOne({ where: { gateway_payout_id: gatewayPayoutId } });
    if (!p) return;
    if (p.status === 'PAID') {
      // A transfer reversed after it was paid needs a person: the money came back to our account
      if (!ok) contextLogger('Payouts').error('payout reversed after it was paid', { payoutId: p.id, reason });
      return;
    }
    const now = this.clock.now();
    await this.payoutModel.update(ok ? { status: 'PAID', paid_at: now } : { status: 'FAILED' }, {
      where: { id: p.id },
    });
    const members = await this.coachModel.findAll({
      attributes: ['user_id'],
      where: p.academy_id ? { academy_id: p.academy_id } : { id: p.coach_id! },
    });
    const academy = p.academy_id ? await this.academyModel.findOne({ where: { id: p.academy_id } }) : null;
    const targets = new Set([
      ...(academy ? [academy.admin_user_id] : []),
      ...(p.academy_id ? [] : members.map((m) => m.user_id)),
    ]);
    for (const userId of targets) {
      await this.notifications
        .notify(
          ok
            ? {
                userId,
                event: 'PAYOUT_SENT',
                title: 'Payout sent',
                body: `${rs(p.net_paise)} is on its way to your account.`,
                deepLink: 'whistleup://coach/earnings',
              }
            : {
                userId,
                event: 'PAYOUT_FAILED',
                title: 'Payout failed',
                body: `We could not send ${rs(p.net_paise)}${reason ? ` (${reason})` : ''}. We will retry after checking your payout account.`,
                deepLink: 'whistleup://coach/earnings',
              },
        )
        .catch(() => undefined);
    }
  }

  /** Dev/mock only: settle a PROCESSING payout through the same signed webhook a gateway would send. */
  async devSettle(payoutId: string, ok: boolean) {
    const p = await this.payoutModel.findOne({ where: { id: payoutId } });
    if (!p?.gateway_payout_id) throw new AppError('NOT_FOUND', 'Payout is not being processed', 404);
    const body = Buffer.from(
      JSON.stringify({
        id: `evt_${newId()}`,
        event: ok ? 'payout.processed' : 'payout.failed',
        payload: { payoutId: p.gateway_payout_id, reason: ok ? undefined : 'Beneficiary bank declined (mock)' },
      }),
    );
    if (!(this.gateway instanceof MockPaymentGateway)) throw new AppError('NOT_FOUND', 'Not found', 404);
    return this.handleWebhook(body, { 'x-signature': this.gateway.signWebhook(body) });
  }

  // ---------- statement PDF ----------
  async statementPdf(id: string, exp: string, sig: string): Promise<Buffer> {
    if (!statementLinkValid(id, exp, sig, this.clock.now().getTime()))
      throw new AppError('FORBIDDEN', 'Link expired or invalid', 403);
    const p = await this.payoutModel.findOne({ where: { id } });
    if (!p) throw new AppError('NOT_FOUND', 'Payout not found', 404);
    const name = (await this.names([p]))(p);
    const items = await this.sequelize.query<{ kind: string; amount_paise: number; at: Date }>(
      `
      SELECT CASE WHEN i.refund_id IS NULL THEN 'Payment' ELSE 'Refund' END AS kind, i.amount_paise, COALESCE(pay.captured_at, r.updated_at) AS at
      FROM payout_items i LEFT JOIN payments pay ON pay.id = i.payment_id LEFT JOIN refunds r ON r.id = i.refund_id
      WHERE i.payout_id = $1::uuid ORDER BY at LIMIT 28`,
      { bind: [id], type: QueryTypes.SELECT },
    );
    const d = (x: Date) => x.toISOString().slice(0, 10);
    return simplePdf([
      { text: 'WhistleUp', size: 20, bold: true },
      { text: 'Payout statement', size: 12, gap: 4 },
      { text: `Payee: ${name}`, gap: 16, bold: true },
      { text: `Period: ${d(p.period_start)} to ${d(p.period_end)}   Scheduled: ${d(p.scheduled_for)}` },
      { text: `Gross collected: ${rs(p.gross_paise)}`, gap: 12 },
      { text: `Platform commission: -${rs(p.commission_paise)}` },
      { text: `GST on commission: -${rs(p.gst_on_commission_paise)}` },
      { text: `Refunds: -${rs(p.refunds_paise)}` },
      { text: `Net payout: ${rs(p.net_paise)}`, bold: true, size: 13, gap: 6 },
      { text: `Status: ${p.status}`, gap: 4 },
      { text: 'Items', bold: true, gap: 14 },
      ...items.map((i) => ({ text: `${d(i.at)}  ${i.kind}  ${rs(Math.abs(i.amount_paise))}`, size: 9 })),
    ]);
  }
}
