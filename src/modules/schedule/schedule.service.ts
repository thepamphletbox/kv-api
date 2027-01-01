import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, fn, col } from 'sequelize';
import { AuthUser } from '../../common/auth';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { addDays, DAY_MS, IST_MS, istDateOf, istTimeOf } from '../../domain/time';
import { CoachService } from '../coach/coach.service';
import {
  Batch,
  Booking,
  CoachTimeOff,
  Enrolment,
  Player,
  Session,
  SessionParticipant,
  Slot,
  Venue,
} from '../../models';

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date');
const query = z.object({ from: date, to: date, venueId: z.string().uuid().optional() });
const MAX_DAYS = 62;

const istStart = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - IST_MS);
function t12(at: Date): string {
  const [h, m] = istTimeOf(at).split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`;
}
const ap = (at: Date) => (Number(istTimeOf(at).slice(0, 2)) < 12 ? 'AM' : 'PM');
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

@Injectable()
export class ScheduleService {
  constructor(
    @InjectModel(CoachTimeOff) private readonly coachTimeOffModel: typeof CoachTimeOff,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(Session) private readonly sessionModel: typeof Session,
    @InjectModel(Slot) private readonly slotModel: typeof Slot,
    private readonly coach: CoachService,
  ) {}

  /** S09: sessions, open slots (grouped per day/venue/price), booked 1-on-1s and blocked time for [from, to] (IST dates). */
  async get(user: AuthUser, q: Record<string, any>) {
    const p = parse(query, { from: q.from, to: q.to, venueId: q.venueId });
    if (p.to < p.from)
      throw new AppError('VALIDATION_FAILED', '`to` must be on or after `from`', 400, [
        { field: 'to', message: 'must be on or after from' },
      ]);
    if ((Date.parse(p.to) - Date.parse(p.from)) / DAY_MS + 1 > MAX_DAYS)
      throw new AppError('VALIDATION_FAILED', `Range is limited to ${MAX_DAYS} days`, 400, [
        { field: 'to', message: 'range too long' },
      ]);
    const coach = await this.coach.coachOf(user.id);
    const start = istStart(p.from);
    const end = istStart(addDays(p.to, 1));
    const venueWhere = p.venueId ? { venue_id: p.venueId } : {};

    const [sessions, slots, off] = await Promise.all([
      this.sessionModel.findAll({
        where: { coach_id: coach.id, kind: 'BATCH', starts_at: { [Op.gte]: start, [Op.lt]: end }, ...venueWhere },
        include: [
          { model: Batch, as: 'batches' },
          { model: Venue, as: 'venues' },
          { model: SessionParticipant, as: 'session_participants', separate: true, attributes: ['is_trial'] },
        ],
        order: [['starts_at', 'ASC']],
      }),
      this.slotModel.findAll({
        where: {
          coach_id: coach.id,
          status: { [Op.in]: ['OPEN', 'HELD', 'BOOKED'] },
          starts_at: { [Op.gte]: start, [Op.lt]: end },
          ...venueWhere,
        },
        include: [
          { model: Venue, as: 'venues' },
          {
            model: Booking,
            as: 'bookings',
            separate: true,
            where: { status: { [Op.in]: ['HELD', 'CONFIRMED', 'COMPLETED'] } },
            include: [{ model: Player, as: 'players' }],
          },
        ],
        order: [['starts_at', 'ASC']],
      }),
      this.coachTimeOffModel.findAll({
        where: {
          coach_id: coach.id,
          starts_at: { [Op.lt]: end },
          ends_at: { [Op.gt]: start },
          ...(p.venueId ? { [Op.or]: [{ venue_id: null }, { venue_id: p.venueId }] } : {}),
        },
      }),
    ]);

    const batchIds = [...new Set(sessions.map((s) => s.batch_id!))];
    const enrol = (await this.enrolmentModel.findAll({
      attributes: ['batch_id', 'status', [fn('COUNT', col('*')), 'n']],
      where: { batch_id: { [Op.in]: batchIds }, status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE', 'WAITLISTED'] } },
      group: ['batch_id', 'status'],
      raw: true,
    })) as unknown as { batch_id: string; status: string; n: number }[];
    const count = (batchId: string, waitlist: boolean) =>
      enrol
        .filter((e) => e.batch_id === batchId && (e.status === 'WAITLISTED') === waitlist)
        .reduce((a, e) => a + e.n, 0);

    const items: any[] = [];
    for (const s of sessions) {
      const cancelled = s.status === 'CANCELLED';
      items.push({
        type: 'BATCH_SESSION',
        startsAt: s.starts_at.toISOString(),
        endsAt: s.ends_at.toISOString(),
        title: s.batches!.title,
        subtitle: cancelled
          ? `Cancelled${s.cancel_reason ? ` · ${s.cancel_reason}` : ''}`
          : `${t12(s.starts_at)}–${t12(s.ends_at)} ${ap(s.ends_at)} · ${s.venues.name}`,
        sessionId: s.id,
        slotIds: [],
        enrolled: count(s.batch_id!, false),
        capacity: s.batches!.capacity,
        waitlist: count(s.batch_id!, true),
        isTrial: s.session_participants.some((x) => x.is_trial),
        tone: cancelled ? 'muted' : 'primary',
      });
    }
    // open slots: one row per IST day + venue + price, listing every start time
    const groups = new Map<string, typeof slots>();
    for (const s of slots.filter((x) => x.status === 'OPEN')) {
      const k = `${istDateOf(s.starts_at)}|${s.venue_id}|${s.price_paise}|${s.sport_code}`;
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    for (const g of groups.values()) {
      const last = g[g.length - 1];
      items.push({
        type: 'SLOTS_OPEN',
        startsAt: g[0].starts_at.toISOString(),
        endsAt: new Date(last.starts_at.getTime() + last.duration_min * 60_000).toISOString(),
        title: `1-on-1 · ${g.length} open`,
        subtitle: `${g.map((x) => t12(x.starts_at)).join(' · ')} ${ap(last.starts_at)} · ${rupees(g[0].price_paise)} each`,
        sessionId: null,
        slotIds: g.map((x) => x.id),
        enrolled: 0,
        capacity: g.length,
        waitlist: 0,
        isTrial: false,
        tone: 'accent',
      });
    }
    for (const s of slots.filter((x) => x.status !== 'OPEN')) {
      const bk = s.bookings[0];
      const who = bk ? `${bk.players.first_name} ${bk.players.last_name.charAt(0)}` : 'Reserved';
      items.push({
        type: 'ONE_ON_ONE',
        startsAt: s.starts_at.toISOString(),
        endsAt: new Date(s.starts_at.getTime() + s.duration_min * 60_000).toISOString(),
        title: `1-on-1 · ${who}`,
        subtitle: `${t12(s.starts_at)} ${ap(s.starts_at)} · ${s.venues.name}${s.status === 'HELD' ? ' · payment pending' : ''}`,
        sessionId: bk?.session_id ?? null,
        slotIds: [s.id],
        enrolled: 1,
        capacity: 1,
        waitlist: 0,
        isTrial: bk?.type === 'TRIAL',
        tone: s.status === 'HELD' ? 'muted' : 'success',
      });
    }
    for (const o of off) {
      const s = o.starts_at < start ? start : o.starts_at;
      const e = o.ends_at > end ? end : o.ends_at; // clipped to the requested range
      items.push({
        type: 'BLOCKED',
        startsAt: s.toISOString(),
        endsAt: e.toISOString(),
        title: o.reason,
        subtitle: o.venue_id ? 'Time off · one venue' : 'Time off',
        sessionId: null,
        slotIds: [],
        enrolled: 0,
        capacity: 0,
        waitlist: 0,
        isTrial: false,
        tone: 'muted',
      });
    }
    return items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }
}
