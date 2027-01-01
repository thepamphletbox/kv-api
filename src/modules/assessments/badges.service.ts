import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Clock } from '../../common/clock';
import { NotificationsService } from '../notifications/notifications.service';
import { Assessment, AssessmentScore, Attendance, Badge, Player, PlayerBadge, Session } from '../../models';
import { insertNew } from '../../database/insert-new';

/** BR-48 badges: STREAK_10, FIRST_ASSESSMENT, SKILL_UP, SKILL_8 and per-sport skill thresholds (rule.type = SKILL_MIN). */
@Injectable()
export class BadgesService {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(Badge) private readonly badgeModel: typeof Badge,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(PlayerBadge) private readonly playerBadgeModel: typeof PlayerBadge,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
  ) {}

  /** longest run of consecutive PRESENT marks (EXCUSED and cancelled sessions are skipped, ABSENT breaks it) */
  static longestStreak(statuses: string[]): number {
    let best = 0;
    let run = 0;
    for (const s of statuses) {
      if (s === 'EXCUSED') continue;
      run = s === 'PRESENT' ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  }

  async evaluate(playerId: string, sportCode: string): Promise<string[]> {
    const [all, owned, assessments, att] = await Promise.all([
      this.badgeModel.findAll({ where: { [Op.or]: [{ sport_code: null }, { sport_code: sportCode }] } }),
      this.playerBadgeModel.findAll({ attributes: ['badge_code'], where: { player_id: playerId } }),
      this.assessmentModel.findAll({
        where: { player_id: playerId, sport_code: sportCode },
        include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
        order: [
          ['period_month', 'ASC'],
          ['updated_at', 'ASC'],
        ],
      }),
      this.attendanceModel.findAll({
        attributes: ['status'],
        where: {
          player_id: playerId,
          '$sessions.sport_code$': sportCode,
          '$sessions.status$': { [Op.ne]: 'CANCELLED' },
        },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
        order: [[{ model: Session, as: 'sessions' }, 'starts_at', 'ASC']],
      }),
    ]);
    const have = new Set(owned.map((o) => o.badge_code));
    const tmpl = (a: (typeof assessments)[number]) => a.assessment_scores.filter((s) => !s.is_custom);
    const earned = new Set<string>();
    if (assessments.length) earned.add('FIRST_ASSESSMENT');
    if (assessments.some((a) => tmpl(a).some((s) => s.score >= 8))) earned.add('SKILL_8');
    for (let i = 1; i < assessments.length; i++) {
      const prev = new Map(tmpl(assessments[i - 1]).map((s) => [s.skill_code, s.score]));
      if (tmpl(assessments[i]).some((s) => prev.has(s.skill_code) && s.score - prev.get(s.skill_code)! >= 2))
        earned.add('SKILL_UP');
    }
    if (BadgesService.longestStreak(att.map((a) => a.status)) >= 10) earned.add('STREAK_10');
    for (const b of all) {
      const r: any = b.rule;
      if (
        r?.type === 'SKILL_MIN' &&
        assessments.some((a) => a.assessment_scores.some((s) => s.skill_code === r.skillCode && s.score >= r.minScore))
      )
        earned.add(b.code);
    }
    const known = new Set(all.map((b) => b.code));
    const fresh = [...earned].filter((c) => known.has(c) && !have.has(c));
    if (!fresh.length) return [];
    const now = this.clock.now();
    const owner = (await this.playerModel.findOne({ where: { id: playerId } }))?.owner_user_id;
    const created: string[] = [];
    for (const code of fresh) {
      const added = await insertNew(this.playerBadgeModel, [
        { player_id: playerId, badge_code: code, sport_code: sportCode, awarded_at: now },
      ]);
      if (added && owner) {
        created.push(code);
        const label = all.find((b) => b.code === code)!.label;
        await this.notifications
          .notify({
            userId: owner,
            event: 'BADGE_EARNED',
            title: 'New progress badge earned',
            body: label,
            deepLink: `whistleup://players/${playerId}/sports/${sportCode}`,
          })
          .catch(() => undefined);
      }
    }
    return created;
  }

  /** nightly job: streaks need no assessment, so sweep every player with attendance in the last 40 days */
  async nightly() {
    const since = new Date(this.clock.now().getTime() - 40 * 86_400_000);
    const rows = await this.sequelize.query<{ player_id: string; sport_code: string }>(
      `
      SELECT DISTINCT a.player_id, s.sport_code FROM attendance a JOIN sessions s ON s.id = a.session_id
      WHERE a.status = 'PRESENT' AND s.starts_at >= $1`,
      { bind: [since], type: QueryTypes.SELECT },
    );
    let n = 0;
    for (const r of rows) n += (await this.evaluate(r.player_id, r.sport_code)).length;
    return n;
  }
}
