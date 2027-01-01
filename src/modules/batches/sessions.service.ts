import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, literal } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppConfig } from '../../common/app-config.service';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { generateSessions, ScheduleEntry } from '../../domain/sessions-gen';
import { istDateOf, overlaps } from '../../domain/time';
import { NotificationsService } from '../notifications/notifications.service';
import { Batch, BatchSchedule, CoachTimeOff, Player, Session, SessionParticipant } from '../../models';
import { insertNew } from '../../database/insert-new';

const hhmm = (d: Date) => d.toISOString().slice(11, 16); // TIME columns come back as 1970-01-01T HH:MM Z

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Batch) private readonly batchModel: typeof Batch,
    @InjectModel(BatchSchedule) private readonly batchScheduleModel: typeof BatchSchedule,
    @InjectModel(CoachTimeOff) private readonly coachTimeOffModel: typeof CoachTimeOff,
    @InjectModel(Session) private readonly sessionModel: typeof Session,
    @InjectModel(SessionParticipant) private readonly sessionParticipantModel: typeof SessionParticipant,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly cfg: AppConfig,
    private readonly notifications: NotificationsService,
  ) {}

  async scheduleOf(batchId: string): Promise<ScheduleEntry[]> {
    const rows = await this.batchScheduleModel.findAll({
      where: { batch_id: batchId },
      order: [
        ['weekday', 'ASC'],
        ['start_time', 'ASC'],
      ],
    });
    return rows.map((r) => ({ weekday: r.weekday, startTime: hhmm(r.start_time), durationMin: r.duration_min }));
  }

  /**
   * BR-16 (idempotent): bring the batch's future sessions in line with its weekly pattern for the next 8 weeks.
   * Creates missing sessions; with `regenerate` also removes future sessions that no longer match the pattern
   * (deleted when nobody is expected and nothing was marked, otherwise cancelled). Past sessions are never touched.
   * Sessions inside a coach time-off block are not created.
   */
  async generateForBatch(batchId: string, opts: { regenerate?: boolean } = {}) {
    const b = await this.batchModel.findOne({ where: { id: batchId } });
    if (!b || b.status !== 'ACTIVE') return { created: 0, removed: 0, cancelled: 0 };
    const now = this.clock.now();
    const weeks = await this.cfg.get<number>('SESSION_GENERATION_WEEKS', 8);
    const schedule = await this.scheduleOf(batchId);
    const wanted = generateSessions(
      schedule,
      istDateOf(b.start_date),
      b.end_date ? istDateOf(b.end_date) : null,
      now,
      weeks,
    );
    const off = await this.coachTimeOffModel.findAll({
      where: {
        coach_id: b.coach_id,
        ends_at: { [Op.gt]: now },
        [Op.or]: [{ venue_id: null }, { venue_id: b.venue_id }],
      },
    });
    const allowed = wanted.filter((w) => !off.some((o) => overlaps(w.startsAt, w.endsAt, o.starts_at, o.ends_at)));

    let removed = 0;
    let cancelled = 0;
    if (opts.regenerate) {
      const keep = new Set(wanted.map((w) => `${w.startsAt.getTime()}:${w.endsAt.getTime()}`));
      const future = (await this.sessionModel.findAll({
        attributes: [
          'id',
          'starts_at',
          'ends_at',
          [literal('(SELECT COUNT(*) FROM attendance a WHERE a.session_id = "Session"."id")'), 'marked'],
          [literal('(SELECT COUNT(*) FROM session_participants p WHERE p.session_id = "Session"."id")'), 'expected'],
        ],
        where: { batch_id: batchId, status: 'SCHEDULED', starts_at: { [Op.gt]: now } },
        raw: true,
      })) as unknown as { id: string; starts_at: Date; ends_at: Date; marked: number; expected: number }[];
      for (const s of future) {
        if (keep.has(`${s.starts_at.getTime()}:${s.ends_at.getTime()}`)) continue;
        if (s.marked === 0 && s.expected === 0) {
          await this.sessionModel.destroy({ where: { id: s.id } });
          removed += 1;
        } else if (s.marked === 0) {
          await this.cancelSessions([s.id], 'Schedule changed', { notify: true });
          cancelled += 1;
        }
      }
    }
    const created = await insertNew(
      this.sessionModel,
      allowed.map((w) => ({
        id: newId(),
        kind: 'BATCH' as const,
        batch_id: b.id,
        coach_id: b.coach_id,
        sport_code: b.sport_code,
        venue_id: b.venue_id,
        starts_at: w.startsAt,
        ends_at: w.endsAt,
        created_at: now,
      })), // unique (batch_id, starts_at)
    );
    await this.syncParticipants(batchId);
    return { created, removed, cancelled };
  }

  /**
   * Roster materialisation: every ACTIVE/RENEWAL_DUE enrolment is expected at the batch's future sessions inside its cycle
   * (PACKAGE and PER_SESSION: only the first `sessions_remaining` of them). Idempotent.
   */
  async syncParticipants(batchId: string, enrolmentId?: string) {
    const now = this.clock.now();
    const only = enrolmentId ? 'AND e.id = $3::uuid' : '';
    await this.sequelize.query(
      `
      INSERT INTO session_participants (session_id, player_id, enrolment_id, is_trial)
      SELECT x.session_id, x.player_id, x.enrolment_id, false FROM (
        SELECT s.id AS session_id, e.player_id, e.id AS enrolment_id, e.sessions_remaining, e.plan,
               ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY s.starts_at) AS rn
        FROM sessions s JOIN enrolments e ON e.batch_id = s.batch_id
        WHERE s.batch_id = $1::uuid AND s.status = 'SCHEDULED' AND s.starts_at > $2
          AND e.status IN ('ACTIVE', 'RENEWAL_DUE') ${only}
          AND (e.cycle_start IS NULL OR (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date >= e.cycle_start)
          AND (e.cycle_end IS NULL OR (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date <= e.cycle_end)
      ) x
      WHERE (x.plan NOT IN ('PACKAGE', 'PER_SESSION') OR x.rn <= COALESCE(x.sessions_remaining, 1))
      ON CONFLICT (session_id, player_id) DO NOTHING`,
      { bind: enrolmentId ? [batchId, now, enrolmentId] : [batchId, now] },
    );
  }

  /** Remove a closed enrolment from future rosters (past sessions keep their history). */
  async dropParticipants(enrolmentId: string) {
    await this.sequelize.query(
      `
      DELETE FROM session_participants sp USING sessions s
      WHERE sp.session_id = s.id AND sp.enrolment_id = $1::uuid AND s.starts_at > $2
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = sp.session_id AND a.player_id = sp.player_id)`,
      { bind: [enrolmentId, this.clock.now()] },
    );
  }

  /** Nightly job body (daily 01:00 IST): every ACTIVE batch. */
  async generateAll() {
    const batches = await this.batchModel.findAll({ attributes: ['id'], where: { status: 'ACTIVE' } });
    let created = 0;
    for (const b of batches) created += (await this.generateForBatch(b.id)).created;
    return { batches: batches.length, created };
  }

  /** Cancel sessions (status CANCELLED + reason) and tell every expected player's parent/owner (BR-17). */
  async cancelSessions(ids: string[], reason: string, opts: { notify?: boolean } = { notify: true }) {
    if (!ids.length) return;
    await this.sessionModel.update(
      { status: 'CANCELLED', cancel_reason: reason },
      { where: { id: { [Op.in]: ids }, status: 'SCHEDULED' } },
    );
    if (opts.notify === false) return;
    const parts = await this.sessionParticipantModel.findAll({
      where: { session_id: { [Op.in]: ids } },
      include: [
        { model: Player, as: 'players', attributes: ['owner_user_id'] },
        { model: Session, as: 'sessions', include: [{ model: Batch, as: 'batches', attributes: ['title'] }] },
      ],
    });
    const seen = new Set<string>();
    for (const p of parts) {
      const key = `${p.session_id}:${p.players.owner_user_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await this.notifications.notify({
        userId: p.players.owner_user_id,
        event: 'SESSION_CANCELLED',
        title: 'Session cancelled',
        body: `${p.sessions.batches?.title ?? '1-on-1 session'} on ${istDateOf(p.sessions.starts_at)} was cancelled: ${reason}`,
        deepLink: `whistleup://sessions/${p.session_id}`,
        sameDay: istDateOf(p.sessions.starts_at) === istDateOf(this.clock.now()),
      });
    }
  }
}
