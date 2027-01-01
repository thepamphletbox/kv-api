import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, fn, col } from 'sequelize';
import { AppConfig } from '../../common/app-config.service';
import { Clock } from '../../common/clock';
import { coachScore, CoachScoreWeights, DEFAULT_WEIGHTS } from '../../domain/scores';
import {
  Assessment,
  AssessmentScore,
  Attendance,
  Batch,
  ChatThread,
  Coach,
  CoachScore,
  CoachSport,
  Credential,
  Enrolment,
  Review,
  Session,
  User,
} from '../../models';

const DAY = 86_400_000;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** BR-20 Coach Score per coach and sport, stored in coach_scores (nightly 02:00 IST, and on demand). */
@Injectable()
export class CoachScoresService {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(ChatThread) private readonly chatThreadModel: typeof ChatThread,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(CoachScore) private readonly coachScoreModel: typeof CoachScore,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(Credential) private readonly credentialModel: typeof Credential,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(Review) private readonly reviewModel: typeof Review,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  async recompute(coachId: string, sportCode: string) {
    const now = this.clock.now();
    const coach = await this.coachModel.findOne({
      where: { id: coachId },
      include: [{ model: User, as: 'users' }],
      rejectOnEmpty: true,
    });
    const [cs, weights, prior, stars, creds] = await Promise.all([
      this.coachSportModel.findOne({ where: { coach_id: coachId, sport_code: sportCode } }),
      this.config.get<CoachScoreWeights>('COACH_SCORE_WEIGHTS', DEFAULT_WEIGHTS),
      this.config.get<{ count: number; mean: number }>('REVIEW_PRIOR', { count: 10, mean: 4 }),
      this.reviewModel.findOne({
        attributes: [
          [fn('COUNT', col('*')), 'n'],
          [fn('SUM', col('stars')), 'sum'],
        ],
        where: { coach_id: coachId, sport_code: sportCode, status: 'PUBLISHED' },
        raw: true,
      }) as unknown as Promise<{ n: number; sum: number | null }>,
      this.credentialModel.count({
        where: {
          coach_id: coachId,
          type: { [Op.in]: ['NIS', 'SAI', 'FEDERATION_LICENCE'] as any },
          [Op.or]: [{ sport_code: null }, { sport_code: sportCode }],
        },
      }),
    ]);
    const [retention, activeStudents] = await this.retention(coachId, sportCode, now);
    const meanDelta = await this.improvement(coachId, sportCode, now);
    const hours = await this.responseHours(coachId, now);
    const r = coachScore(
      {
        reviewCount: stars.n,
        sumStars: stars.sum ?? 0,
        retention,
        meanSkillDelta: meanDelta,
        verification: {
          verified: cs?.status === 'VERIFIED',
          policeVerified: coach.police_verified,
          nisOrSaiOrFederation: creds > 0,
        },
        medianFirstResponseHours: hours,
        prior,
      },
      weights,
    );
    const d4 = (n: number) => Math.round(n * 10000) / 10000;
    const data = {
      score: r.score,
      r_reviews: d4(r.R),
      r_retention: d4(r.RET),
      r_improvement: d4(r.IMP),
      r_verification: d4(r.VER),
      r_responsiveness: d4(r.RESP),
      review_count: stars.n,
      review_avg: stars.n && stars.sum ? Math.round((stars.sum / stars.n) * 100) / 100 : null,
      active_students: activeStudents,
      retention_pct: retention == null ? null : Math.round(retention * 100),
      computed_at: now,
    };
    await this.coachScoreModel.upsert({ coach_id: coachId, sport_code: sportCode, ...data });
    return r.score;
  }

  /** players ACTIVE 60 days ago who attended >=1 session in the last 30 days; null with fewer than 5 such players (RET = 0.5) */
  private async retention(coachId: string, sportCode: string, now: Date): Promise<[number | null, number]> {
    const ago60 = new Date(now.getTime() - 60 * DAY);
    const ago30 = new Date(now.getTime() - 30 * DAY);
    const [then, current] = await Promise.all([
      this.enrolmentModel.findAll({
        attributes: ['player_id'],
        where: {
          '$batches.coach_id$': coachId,
          '$batches.sport_code$': sportCode,
          created_at: { [Op.lte]: ago60 },
          [Op.or]: [
            { status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] } },
            { status: { [Op.in]: ['LAPSED', 'CANCELLED'] }, updated_at: { [Op.gte]: ago60 } },
          ],
        },
        include: [{ model: Batch, as: 'batches', attributes: [] }],
      }),
      this.enrolmentModel.findAll({
        attributes: ['player_id'],
        where: {
          '$batches.coach_id$': coachId,
          '$batches.sport_code$': sportCode,
          status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] },
        },
        include: [{ model: Batch, as: 'batches', attributes: [] }],
      }),
    ]);
    const base = [...new Set(then.map((e) => e.player_id))];
    const active = new Set(current.map((e) => e.player_id)).size;
    if (base.length < 5) return [null, active];
    const kept = await this.attendanceModel.findAll({
      attributes: ['player_id'],
      where: {
        player_id: { [Op.in]: base },
        status: 'PRESENT',
        '$sessions.coach_id$': coachId,
        '$sessions.sport_code$': sportCode,
        '$sessions.starts_at$': { [Op.gte]: ago30, [Op.lte]: now },
      },
      include: [{ model: Session, as: 'sessions', attributes: [] }],
      group: ['Attendance.player_id'],
    });
    return [kept.length / base.length, active];
  }

  /** mean (latest - earliest) template-skill mean over players with >=2 assessments by this coach in 120 days; null below 3 players */
  private async improvement(coachId: string, sportCode: string, now: Date): Promise<number | null> {
    const rows = await this.assessmentModel.findAll({
      where: {
        coach_id: coachId,
        sport_code: sportCode,
        created_at: { [Op.gte]: new Date(now.getTime() - 120 * DAY) },
      },
      include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
      order: [
        ['period_month', 'ASC'],
        ['created_at', 'ASC'],
      ],
    });
    const by = new Map<string, number[]>();
    for (const a of rows) {
      const t = a.assessment_scores.filter((s) => !s.is_custom).map((s) => s.score);
      if (!t.length) continue;
      by.set(a.player_id, [...(by.get(a.player_id) ?? []), t.reduce((x, y) => x + y, 0) / t.length]);
    }
    const deltas = [...by.values()].filter((m) => m.length >= 2).map((m) => m[m.length - 1] - m[0]);
    return deltas.length < 3 ? null : deltas.reduce((x, y) => x + y, 0) / deltas.length;
  }

  /** median hours to first reply on member-started threads of the last 30 days; unanswered ones older than 48 h count as 48 h */
  private async responseHours(coachId: string, now: Date): Promise<number | null> {
    const threads = await this.chatThreadModel.findAll({
      where: {
        coach_id: coachId,
        created_at: { [Op.gte]: new Date(now.getTime() - 30 * DAY) },
        started_by_user_id: {
          [Op.ne]: (await this.coachModel.findOne({ where: { id: coachId }, rejectOnEmpty: true })).user_id,
        },
      },
    });
    const hs: number[] = [];
    for (const t of threads) {
      if (t.first_response_at) hs.push((t.first_response_at.getTime() - t.created_at.getTime()) / 3_600_000);
      else if (now.getTime() - t.created_at.getTime() >= 48 * 3_600_000) hs.push(48);
    }
    return hs.length ? median(hs) : null;
  }

  async recomputeAll(opts: { coachId?: string } = {}) {
    const rows = await this.coachSportModel.findAll({
      attributes: ['coach_id', 'sport_code'],
      where: { ...(opts.coachId ? { coach_id: opts.coachId } : {}), status: { [Op.in]: ['VERIFIED', 'SUBMITTED'] } },
    });
    for (const r of rows) await this.recompute(r.coach_id, r.sport_code);
    return rows.length;
  }
}
