import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes, UniqueConstraintError } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppConfig } from '../../common/app-config.service';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { checkEligibility } from '../../domain/eligibility';
import { seatsLeft } from '../../domain/seats';
import { addDays, istDateOf } from '../../domain/time';
import { BatchesService } from '../batches/batches.service';
import { SessionsService } from '../batches/sessions.service';
import { dateStr } from '../me/presenters';
import { NotificationsService } from '../notifications/notifications.service';
import { PlayersService } from '../players/players.service';
import { cycleFor, planAllowed, priceFor, Plan } from './pricing';
import {
  Attendance,
  Batch,
  City,
  Coach,
  CoachSport,
  Enrolment,
  Favourite,
  Player,
  Review,
  Session,
} from '../../models';

const createSchema = z.object({
  batchId: z.string().uuid(),
  playerId: z.string().uuid(),
  plan: z.enum(['MONTHLY', 'QUARTERLY', 'PER_SESSION', 'PACKAGE']),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  joinWaitlistIfFull: z.boolean().default(true),
});
const STATUSES = [
  'WAITLISTED',
  'OFFERED',
  'PENDING_PAYMENT',
  'ACTIVE',
  'RENEWAL_DUE',
  'LAPSED',
  'CANCELLED',
  'EXPIRED',
] as const;
const listSchema = z.object({ playerId: z.string().uuid().optional(), status: z.enum(STATUSES).optional() });
const LIVE = ['WAITLISTED', 'OFFERED', 'PENDING_PAYMENT', 'ACTIVE', 'RENEWAL_DUE'] as const;
const SEAT = ['ACTIVE', 'RENEWAL_DUE', 'PENDING_PAYMENT', 'OFFERED'] as const;
const MAX_START_AHEAD_DAYS = 60;

@Injectable()
export class EnrolmentsService {
  constructor(
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(Batch) private readonly batchModel: typeof Batch,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(Favourite) private readonly favouriteModel: typeof Favourite,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(Review) private readonly reviewModel: typeof Review,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly cfg: AppConfig,
    private readonly players: PlayersService,
    private readonly batches: BatchesService,
    private readonly sessions: SessionsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- create ----------
  async create(user: AuthUser, body: unknown) {
    const b = parse(createSchema, body);
    await this.expireDue();
    const player = await this.playerModel.findOne({
      where: { id: b.playerId, owner_user_id: user.id, deleted_at: null },
    });
    if (!player) throw new AppError('NOT_FOUND', 'Player not found', 404);
    const batch = await this.batchModel.findOne({
      where: { id: b.batchId },
      include: [{ model: Coach, as: 'coaches' }],
    });
    if (!batch) throw new AppError('NOT_FOUND', 'Batch not found', 404);
    if (batch.coaches.user_id === user.id) throw new AppError('FORBIDDEN', 'You cannot enrol in your own batch', 403);
    if (batch.status !== 'ACTIVE') throw new AppError('VALIDATION_FAILED', 'This batch is not open for enrolment', 422);
    const cs = await this.coachSportModel.findOne({
      where: { coach_id: batch.coach_id, sport_code: batch.sport_code },
    });
    if (cs?.status !== 'VERIFIED')
      throw new AppError('COACH_NOT_VERIFIED', 'This coach is not verified for this sport yet', 422);
    const now = this.clock.now();
    const elig = checkEligibility(
      { age: ageOn(dateStr(player.dob), now), gender: player.gender },
      { minAge: batch.min_age, maxAge: batch.max_age, gender: batch.gender },
    );
    if (elig)
      throw new AppError(
        elig,
        elig === 'NOT_ELIGIBLE_AGE'
          ? `This batch is for ages ${batch.min_age}-${batch.max_age}`
          : 'This batch is not open to this player',
        422,
      );
    await this.players.assertConsentComplete(player);
    const plan = b.plan as Plan;
    if (!planAllowed(batch, plan))
      throw new AppError('VALIDATION_FAILED', 'Plan not offered by this batch', 422, [
        {
          field: 'plan',
          message: `this batch is ${batch.fee_type}${batch.quarterly_enabled ? ' (quarterly available)' : ''}`,
        },
      ]);

    const today = istDateOf(now);
    const batchStart = istDateOf(batch.start_date);
    const start = b.startDate ?? (batchStart > today ? batchStart : today);
    if (start < today || start < batchStart)
      throw new AppError('VALIDATION_FAILED', 'Start date is in the past or before the batch starts', 422, [
        { field: 'startDate', message: 'too early' },
      ]);
    if (start > addDays(today, MAX_START_AHEAD_DAYS) || (batch.end_date && start > istDateOf(batch.end_date)))
      throw new AppError('VALIDATION_FAILED', 'Start date is too far ahead or after the batch ends', 422, [
        { field: 'startDate', message: 'too late' },
      ]);

    const live = await this.enrolmentModel.findOne({
      where: { batch_id: batch.id, player_id: player.id, status: { [Op.in]: [...LIVE] } },
    });
    if (live)
      throw new AppError(
        'ALREADY_ENROLLED',
        'This player already has an enrolment or waitlist spot in this batch',
        409,
      );

    const { totalPaise } = priceFor(batch, plan);
    const cyc = cycleFor(batch, plan, start);
    const holdMin = await this.cfg.get<number>('ENROLMENT_HOLD_MINUTES', 15);
    const id = newId();
    let outcome: 'HELD' | 'WAITLISTED' | 'FREE';
    try {
      outcome = await this.sequelize.transaction(async (tx) => {
        await this.sequelize.query('SELECT id FROM batches WHERE id = $1::uuid FOR UPDATE', {
          bind: [batch.id],
          type: QueryTypes.SELECT,
          transaction: tx,
        }); // BR-19: serialise seat counting per batch
        const [rows, waiting] = await Promise.all([
          this.enrolmentModel.findAll({
            attributes: ['status', 'hold_expires_at'],
            where: { batch_id: batch.id, status: { [Op.in]: [...SEAT] } },
            transaction: tx,
          }),
          this.enrolmentModel.count({ where: { batch_id: batch.id, status: 'WAITLISTED' }, transaction: tx }),
        ]);
        const left = seatsLeft(
          batch.capacity,
          rows.map((r) => ({ status: r.status, holdExpiresAt: r.hold_expires_at })),
          now,
        );
        const base = {
          id,
          batch_id: batch.id,
          player_id: player.id,
          enrolled_by_user_id: user.id,
          plan,
          created_at: now,
          updated_at: now,
        };
        if (left > 0 && waiting === 0) {
          const free = totalPaise === 0;
          await this.enrolmentModel.create(
            {
              ...base,
              status: free ? 'ACTIVE' : 'PENDING_PAYMENT',
              hold_expires_at: free ? null : new Date(now.getTime() + holdMin * 60_000),
              cycle_start: new Date(`${cyc.cycleStart}T00:00:00Z`),
              cycle_end: cyc.cycleEnd ? new Date(`${cyc.cycleEnd}T00:00:00Z`) : null,
              sessions_remaining: cyc.sessions,
            },
            { transaction: tx },
          );
          return free ? 'FREE' : 'HELD';
        }
        if (!b.joinWaitlistIfFull) throw new AppError('SEAT_UNAVAILABLE', 'This batch is full', 409);
        const maxPos =
          (await this.enrolmentModel.max<number | null, any>('waitlist_position', {
            where: { batch_id: batch.id, status: 'WAITLISTED' },
            transaction: tx,
          })) ?? 0;
        await this.enrolmentModel.create(
          {
            ...base,
            status: 'WAITLISTED',
            waitlist_position: maxPos + 1,
            cycle_start: new Date(`${cyc.cycleStart}T00:00:00Z`),
            cycle_end: cyc.cycleEnd ? new Date(`${cyc.cycleEnd}T00:00:00Z`) : null,
            sessions_remaining: cyc.sessions,
          },
          { transaction: tx },
        );
        return 'WAITLISTED';
      });
    } catch (e: any) {
      if (e instanceof UniqueConstraintError)
        throw new AppError(
          'ALREADY_ENROLLED',
          'This player already has an enrolment or waitlist spot in this batch',
          409,
        );
      throw e;
    }
    if (outcome === 'FREE') await this.activated(id);
    return this.dto(id);
  }

  // ---------- payment hook ----------
  /** Called once payment is captured (BE-24) or directly for free enrolments. Idempotent. */
  async confirm(enrolmentId: string): Promise<void> {
    const e = await this.enrolmentModel.findOne({
      where: { id: enrolmentId },
      include: [{ model: Batch, as: 'batches' }],
    });
    if (!e) throw new AppError('NOT_FOUND', 'Enrolment not found', 404);
    if (e.status === 'ACTIVE') return;
    const now = this.clock.now();
    if (!['PENDING_PAYMENT', 'OFFERED', 'EXPIRED', 'RENEWAL_DUE'].includes(e.status))
      throw new AppError('CONFLICT', `Cannot confirm an enrolment that is ${e.status}`, 409);
    const wasRenewal = e.status === 'RENEWAL_DUE';
    await this.sequelize.transaction(async (tx) => {
      await this.sequelize.query('SELECT id FROM batches WHERE id = $1::uuid FOR UPDATE', {
        bind: [e.batch_id],
        type: QueryTypes.SELECT,
        transaction: tx,
      });
      if (e.status === 'EXPIRED') {
        // paid after the hold ran out: only if the seat is still free
        const rows = await this.enrolmentModel.findAll({
          attributes: ['status', 'hold_expires_at'],
          where: { batch_id: e.batch_id, status: { [Op.in]: [...SEAT] } },
          transaction: tx,
        });
        if (
          seatsLeft(
            e.batches.capacity,
            rows.map((r) => ({ status: r.status, holdExpiresAt: r.hold_expires_at })),
            now,
          ) <= 0
        )
          throw new AppError('SEAT_UNAVAILABLE', 'The seat was released and is no longer free', 409);
      }
      let cycle: { cycle_start?: Date; cycle_end?: Date | null; sessions_remaining?: number | null } = {};
      if (wasRenewal && e.cycle_end) {
        // renewal: the next cycle starts the day after the old one ends
        const start = addDays(dateStr(e.cycle_end), 1);
        const c = cycleFor(e.batches, e.plan as Plan, start);
        cycle = {
          cycle_start: new Date(`${start}T00:00:00Z`),
          cycle_end: c.cycleEnd ? new Date(`${c.cycleEnd}T00:00:00Z`) : null,
          sessions_remaining: c.sessions,
        };
      }
      await this.enrolmentModel.update(
        {
          status: 'ACTIVE',
          hold_expires_at: null,
          offer_expires_at: null,
          waitlist_position: null,
          ...cycle,
          updated_at: now,
        },
        { where: { id: e.id }, transaction: tx },
      );
    });
    if (!wasRenewal) await this.activated(e.id);
    else await this.sessions.syncParticipants(e.batch_id, e.id);
  }

  private async activated(enrolmentId: string) {
    const e = await this.enrolmentModel.findOne({
      where: { id: enrolmentId },
      include: [
        { model: Batch, as: 'batches', include: [{ model: Coach, as: 'coaches' }] },
        { model: Player, as: 'players' },
      ],
      rejectOnEmpty: true,
    });
    await this.sessions.syncParticipants(e.batch_id, e.id);
    const name = `${e.players.first_name} ${e.players.last_name.charAt(0)}`;
    await this.notifications.notify({
      userId: e.enrolled_by_user_id,
      event: 'ENROLMENT_CONFIRMED',
      title: 'Enrolment confirmed',
      body: `${name} is enrolled in ${e.batches.title}.`,
      deepLink: `whistleup://enrolments/${e.id}`,
    });
    await this.notifications.notify({
      userId: e.batches.coaches.user_id,
      event: 'ENROLMENT_CONFIRMED',
      title: 'New student',
      body: `${name} joined ${e.batches.title}.`,
      deepLink: `whistleup://batches/${e.batch_id}`,
    });
  }

  // ---------- waitlist (BR-34) ----------
  /** FIFO: while a seat is free, offer it to the first waitlisted player with a 24 h hold. */
  async promote(batchId: string): Promise<number> {
    const now = this.clock.now();
    const hours = await this.cfg.get<number>('WAITLIST_OFFER_HOURS', 24);
    const offered: string[] = [];
    await this.sequelize.transaction(async (tx) => {
      await this.sequelize.query('SELECT id FROM batches WHERE id = $1::uuid FOR UPDATE', {
        bind: [batchId],
        type: QueryTypes.SELECT,
        transaction: tx,
      });
      const batch = await this.batchModel.findOne({ where: { id: batchId }, transaction: tx });
      if (!batch || batch.status !== 'ACTIVE') return;
      for (;;) {
        const rows = await this.enrolmentModel.findAll({
          attributes: ['status', 'hold_expires_at'],
          where: { batch_id: batchId, status: { [Op.in]: [...SEAT] } },
          transaction: tx,
        });
        if (
          seatsLeft(
            batch.capacity,
            rows.map((r) => ({ status: r.status, holdExpiresAt: r.hold_expires_at })),
            now,
          ) <= 0
        )
          break;
        const next = await this.enrolmentModel.findOne({
          where: { batch_id: batchId, status: 'WAITLISTED' },
          order: [
            ['created_at', 'ASC'],
            ['id', 'ASC'],
          ],
          transaction: tx,
        });
        if (!next) break;
        await this.enrolmentModel.update(
          {
            status: 'OFFERED',
            offer_expires_at: new Date(now.getTime() + hours * 3_600_000),
            waitlist_position: null,
            updated_at: now,
          },
          { where: { id: next.id }, transaction: tx },
        );
        offered.push(next.id);
      }
    });
    for (const id of offered) {
      const e = await this.enrolmentModel.findOne({
        where: { id },
        include: [
          { model: Batch, as: 'batches' },
          { model: Player, as: 'players' },
        ],
        rejectOnEmpty: true,
      });
      await this.notifications.notify({
        userId: e.enrolled_by_user_id,
        event: 'WAITLIST_OFFER',
        title: 'A seat opened up',
        body: `${e.players.first_name} can join ${e.batches.title}. Pay within ${hours} hours to keep the seat.`,
        deepLink: `whistleup://enrolments/${e.id}`,
        expiresAt: e.offer_expires_at ?? undefined,
      });
    }
    await this.alertSeatOpen(batchId);
    return offered.length;
  }

  /** US-DISC-02: seat alerts are one-shot. Fired when a seat is free and nobody is waiting for it. */
  private async alertSeatOpen(batchId: string) {
    const watchers = await this.favouriteModel.findAll({
      attributes: ['user_id', 'coach_id'],
      where: { seat_alert_batch_id: batchId },
    });
    if (!watchers.length) return;
    const batch = await this.batchModel.findOne({ where: { id: batchId } });
    if (!batch || batch.status !== 'ACTIVE') return;
    const now = this.clock.now();
    const rows = await this.enrolmentModel.findAll({
      attributes: ['status', 'hold_expires_at'],
      where: { batch_id: batchId, status: { [Op.in]: [...SEAT] } },
    });
    if (
      seatsLeft(
        batch.capacity,
        rows.map((r) => ({ status: r.status, holdExpiresAt: r.hold_expires_at })),
        now,
      ) <= 0
    )
      return;
    if (await this.enrolmentModel.count({ where: { batch_id: batchId, status: 'WAITLISTED' } })) return;
    for (const w of watchers) {
      const [rCount] = await this.favouriteModel.update(
        { seat_alert_batch_id: null },
        { where: { user_id: w.user_id, coach_id: w.coach_id, seat_alert_batch_id: batchId } },
      );
      if (rCount)
        await this.notifications.notify({
          userId: w.user_id,
          event: 'SEAT_OPENED',
          title: 'A seat opened up',
          body: `${batch.title} has a seat available now.`,
          deepLink: `whistleup://batches/${batchId}`,
        });
    }
  }

  /** Job body (every minute): expire holds and offers, close stopped renewals at cycle end, hand free seats to the waitlist. */
  async expireDue(): Promise<{ expired: number; ended: number; offered: number }> {
    const now = this.clock.now();
    const today = istDateOf(now);
    const touched = new Set<string>();
    const held = await this.enrolmentModel.findAll({
      attributes: ['id', 'batch_id', 'status'],
      where: {
        [Op.or]: [
          { status: 'PENDING_PAYMENT', hold_expires_at: { [Op.lte]: now } },
          { status: 'OFFERED', offer_expires_at: { [Op.lte]: now } },
        ],
      },
    });
    let expired = 0;
    for (const h of held) {
      const [rCount] = await this.enrolmentModel.update(
        { status: 'EXPIRED', hold_expires_at: null, offer_expires_at: null, updated_at: now },
        { where: { id: h.id, status: h.status } },
      );
      expired += rCount;
      touched.add(h.batch_id);
    }
    const stopped = await this.enrolmentModel.findAll({
      attributes: ['id', 'batch_id'],
      where: {
        status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] },
        ends_at_cycle_end: true,
        cycle_end: { [Op.lt]: new Date(`${today}T00:00:00Z`) },
      },
    });
    let ended = 0;
    for (const s of stopped) {
      const [rCount] = await this.enrolmentModel.update(
        { status: 'CANCELLED', autopay_mandate_id: null, updated_at: now },
        { where: { id: s.id, status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] } } },
      );
      if (rCount) {
        ended += 1;
        touched.add(s.batch_id);
        await this.sessions.dropParticipants(s.id);
      }
    }
    const waiting = await this.enrolmentModel.findAll({
      attributes: ['batch_id'],
      where: { status: 'WAITLISTED' },
      group: ['batch_id'],
    });
    waiting.forEach((w) => touched.add(w.batch_id));
    let offered = 0;
    for (const id of touched) offered += await this.promote(id);
    return { expired, ended, offered };
  }

  // ---------- read / cancel ----------
  async list(user: AuthUser, query: Record<string, any>) {
    const q = parse(listSchema, query);
    const mine = await this.playerModel.findAll({
      attributes: ['id'],
      where: { owner_user_id: user.id, deleted_at: null },
    });
    const ids = mine.map((p) => p.id);
    if (q.playerId && !ids.includes(q.playerId)) throw new AppError('NOT_FOUND', 'Player not found', 404);
    const rows = await this.enrolmentModel.findAll({
      attributes: ['id'],
      where: { player_id: q.playerId ? q.playerId : { [Op.in]: ids }, ...(q.status ? { status: q.status } : {}) },
      order: [['created_at', 'DESC']],
      limit: 200,
    });
    return Promise.all(rows.map((r) => this.dto(r.id)));
  }

  async get(user: AuthUser, id: string) {
    const e = await this.enrolmentModel.findOne({
      where: { id },
      include: [
        { model: Player, as: 'players' },
        { model: Batch, as: 'batches', include: [{ model: Coach, as: 'coaches' }] },
      ],
    });
    const admin = user.roles.includes('PLATFORM_ADMIN');
    if (!e || !(e.players.owner_user_id === user.id || e.batches.coaches.user_id === user.id || admin))
      throw new AppError('NOT_FOUND', 'Enrolment not found', 404);
    await this.expireDue();
    return this.dto(id, user);
  }

  /** WAITLISTED/OFFERED/PENDING_PAYMENT: leave and release the seat. ACTIVE/RENEWAL_DUE: stop renewal, keep access until cycle end. */
  async cancel(user: AuthUser, id: string) {
    const e = await this.enrolmentModel.findOne({ where: { id }, include: [{ model: Player, as: 'players' }] });
    if (!e || e.players.owner_user_id !== user.id) throw new AppError('NOT_FOUND', 'Enrolment not found', 404);
    const now = this.clock.now();
    if (['WAITLISTED', 'OFFERED', 'PENDING_PAYMENT'].includes(e.status)) {
      const [rCount] = await this.enrolmentModel.update(
        {
          status: 'CANCELLED',
          hold_expires_at: null,
          offer_expires_at: null,
          waitlist_position: null,
          updated_at: now,
        },
        { where: { id, status: e.status } },
      );
      if (rCount && e.status !== 'WAITLISTED') await this.promote(e.batch_id);
    } else if (['ACTIVE', 'RENEWAL_DUE'].includes(e.status)) {
      await this.enrolmentModel.update(
        { ends_at_cycle_end: true, autopay_mandate_id: null, updated_at: now },
        { where: { id } },
      );
    } else {
      throw new AppError('CONFLICT', `Cannot cancel an enrolment that is ${e.status}`, 409);
    }
    return this.dto(id);
  }

  async dto(id: string, viewer?: AuthUser) {
    const e = await this.enrolmentModel.findOne({
      where: { id },
      include: [
        { model: Player, as: 'players', include: [{ model: City, as: 'cities' }] },
        { model: Batch, as: 'batches' },
      ],
      rejectOnEmpty: true,
    });
    const [batch, [player], attended, reviews, ahead] = await Promise.all([
      this.batches.dto(e.batch_id),
      this.players.dtos([e.players]),
      this.attendanceModel.count({
        where: { player_id: e.player_id, status: 'PRESENT', '$sessions.batch_id$': e.batch_id },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
      }),
      this.reviewModel.count({ where: { enrolment_id: id } }),
      e.status === 'WAITLISTED'
        ? this.enrolmentModel.count({
            where: {
              batch_id: e.batch_id,
              status: 'WAITLISTED',
              [Op.or]: [{ created_at: { [Op.lt]: e.created_at } }, { created_at: e.created_at, id: { [Op.lt]: e.id } }],
            },
          })
        : Promise.resolve(0),
    ]);
    const owner = !viewer || viewer.id === e.players.owner_user_id;
    const { totalPaise, breakdown } = priceFor(e.batches, e.plan as Plan);
    const due = ['PENDING_PAYMENT', 'OFFERED', 'RENEWAL_DUE'].includes(e.status) ? totalPaise : 0;
    return {
      id: e.id,
      status: e.status,
      plan: e.plan,
      batch,
      player: owner ? player : PlayersService.coachView(player),
      cycleStart: e.cycle_start ? dateStr(e.cycle_start) : null,
      cycleEnd: e.cycle_end ? dateStr(e.cycle_end) : null,
      amountDuePaise: due,
      priceBreakdown: breakdown,
      waitlistPosition: e.status === 'WAITLISTED' ? ahead + 1 : null,
      offerExpiresAt: e.offer_expires_at?.toISOString() ?? null,
      holdExpiresAt: e.hold_expires_at?.toISOString() ?? null,
      autopayActive: !!e.autopay_mandate_id,
      endsAtCycleEnd: e.ends_at_cycle_end,
      attendedSessions: attended,
      canReview: attended >= 4 && reviews === 0 && ['ACTIVE', 'RENEWAL_DUE', 'LAPSED', 'CANCELLED'].includes(e.status),
    };
  }
}
