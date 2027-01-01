import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { AppConfig } from '../../common/app-config.service';
import { Clock } from '../../common/clock';
import { DEFAULT_PLAYER_RATING, playerRating, PlayerRatingConfig } from '../../domain/scores';
import { Assessment, AssessmentScore, Attendance, CoachSport, PlayerRating, Session } from '../../models';

const MIN_ATTENDED = 4;
const DAY = 86_400_000;

/** BR-22 Player Rating: stored in player_ratings (null rating = not yet eligible). */
@Injectable()
export class RatingsService {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(PlayerRating) private readonly playerRatingModel: typeof PlayerRating,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  attendedCount(playerId: string, sportCode: string) {
    return this.attendanceModel.count({
      where: { player_id: playerId, status: 'PRESENT', '$sessions.sport_code$': sportCode },
      include: [{ model: Session, as: 'sessions', attributes: [] }],
    });
  }

  /** latest assessment (by month, then time) over all coaches for this player and sport */
  latestAssessment(playerId: string, sportCode: string) {
    return this.assessmentModel.findOne({
      where: { player_id: playerId, sport_code: sportCode },
      include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
      order: [
        ['period_month', 'DESC'],
        ['updated_at', 'DESC'],
      ],
    });
  }

  async recompute(playerId: string, sportCode: string) {
    const [attended, latest] = await Promise.all([
      this.attendedCount(playerId, sportCode),
      this.latestAssessment(playerId, sportCode),
    ]);
    const now = this.clock.now();
    let data: {
      rating: number | null;
      mean_skill: number | null;
      verified_factor: number | null;
      attendance_factor: number | null;
    } = { rating: null, mean_skill: null, verified_factor: null, attendance_factor: null };
    const template = latest?.assessment_scores.filter((s) => !s.is_custom).map((s) => s.score) ?? [];
    if (latest && template.length && attended >= MIN_ATTENDED) {
      const cs = await this.coachSportModel.findOne({ where: { coach_id: latest.coach_id, sport_code: sportCode } });
      const rows = await this.attendanceModel.findAll({
        attributes: ['status'],
        where: {
          player_id: playerId,
          status: { [Op.in]: ['PRESENT', 'ABSENT'] },
          '$sessions.sport_code$': sportCode,
          '$sessions.starts_at$': { [Op.gte]: new Date(now.getTime() - 60 * DAY), [Op.lte]: now },
        },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
      });
      const rate = rows.length ? rows.filter((r) => r.status === 'PRESENT').length / rows.length : 1;
      const cfg = await this.config.get<PlayerRatingConfig>('PLAYER_RATING', DEFAULT_PLAYER_RATING);
      const r = playerRating(
        { templateScores: template, coachVerified: cs?.status === 'VERIFIED', attendanceRate60d: rate },
        cfg,
      );
      data = {
        rating: r.rating,
        mean_skill: Math.round(r.meanSkill * 100) / 100,
        verified_factor: r.v,
        attendance_factor: r.a,
      };
    }
    await this.playerRatingModel.upsert({ player_id: playerId, sport_code: sportCode, ...data, computed_at: now });
    return data.rating;
  }

  /** score at the previous assessment (same attendance and verification factors as now); null without one, or when not rated yet */
  async previousRating(playerId: string, sportCode: string): Promise<number | null> {
    const row = await this.playerRatingModel.findOne({ where: { player_id: playerId, sport_code: sportCode } });
    if (!row || row.rating == null || row.verified_factor == null || row.attendance_factor == null) return null;
    const prev = await this.assessmentModel.findAll({
      where: { player_id: playerId, sport_code: sportCode },
      include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
      order: [
        ['period_month', 'DESC'],
        ['updated_at', 'DESC'],
      ],
      limit: 1,
      offset: 1,
    });
    const t = prev[0]?.assessment_scores.filter((x) => !x.is_custom).map((x) => x.score) ?? [];
    if (!t.length) return null;
    const cfg = await this.config.get<PlayerRatingConfig>('PLAYER_RATING', DEFAULT_PLAYER_RATING);
    const m = t.reduce((a, x) => a + x, 0) / t.length;
    return Math.round(cfg.base + cfg.perPoint * (m - 5) * Number(row.verified_factor) * Number(row.attendance_factor));
  }
  async progressMax(): Promise<number> {
    const cfg = await this.config.get<PlayerRatingConfig>('PLAYER_RATING', DEFAULT_PLAYER_RATING);
    return Math.round(cfg.base + cfg.perPoint * 5); // skill 10, fully verified, full attendance
  }

  /** nightly: every player-sport that has an assessment */
  async recomputeAll() {
    const pairs = await this.assessmentModel.findAll({
      attributes: ['player_id', 'sport_code'],
      group: ['player_id', 'sport_code'],
    });
    for (const p of pairs) await this.recompute(p.player_id, p.sport_code);
    return pairs.length;
  }
}
