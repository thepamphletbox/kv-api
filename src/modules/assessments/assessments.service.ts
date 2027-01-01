import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { buildPage, PageParams } from '../../common/pagination';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { istDateOf } from '../../domain/time';
import { NotificationsService } from '../notifications/notifications.service';
import { PlayersService } from '../players/players.service';
import { BadgesService } from './badges.service';
import { RatingsService } from './ratings.service';
import { Assessment, AssessmentScore, Batch, Coach, CoachSport, Enrolment, Player, SportSkill } from '../../models';

const inputSchema = z.object({
  playerId: z.string().uuid(),
  sportCode: z.string().min(2).max(40),
  batchId: z.string().uuid().optional(),
  scores: z
    .array(z.object({ skillCode: z.string().min(1).max(60), score: z.number().int().min(1).max(10) }))
    .min(1)
    .max(40),
  note: z.string().trim().max(300).optional(),
});

@Injectable()
export class AssessmentsService {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(AssessmentScore) private readonly assessmentScoreModel: typeof AssessmentScore,
    @InjectModel(Batch) private readonly batchModel: typeof Batch,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(SportSkill) private readonly sportSkillModel: typeof SportSkill,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly players: PlayersService,
    private readonly ratings: RatingsService,
    private readonly badges: BadgesService,
    private readonly notifications: NotificationsService,
  ) {}

  private async coachOf(user: AuthUser) {
    const c = await this.coachModel.findOne({ where: { user_id: user.id } });
    if (!c) throw new AppError('FORBIDDEN', 'Coach profile required', 403);
    return c;
  }

  /** BR-47 first day of the current IST month, as a Date at UTC midnight (DATE column) */
  private monthStart(): Date {
    return new Date(`${istDateOf(this.clock.now()).slice(0, 7)}-01T00:00:00Z`);
  }

  private async dto(a: any, coachMini: any) {
    const prevA = await this.assessmentModel.findOne({
      where: {
        player_id: a.player_id,
        sport_code: a.sport_code,
        [Op.or]: [
          { period_month: { [Op.lt]: a.period_month } },
          { period_month: a.period_month, created_at: { [Op.lt]: a.created_at }, id: { [Op.ne]: a.id } },
        ],
      },
      include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
      order: [
        ['period_month', 'DESC'],
        ['updated_at', 'DESC'],
      ],
    });
    const prev = new Map((prevA?.assessment_scores ?? []).map((s) => [s.skill_code, s.score]));
    const [skills, batch] = await Promise.all([
      this.sportSkillModel.findAll({ where: { sport_code: a.sport_code } }),
      a.batch_id ? this.batchModel.findOne({ attributes: ['custom_skills'], where: { id: a.batch_id } }) : null,
    ]);
    const labels = new Map<string, string>(skills.map((s) => [s.code, s.label]));
    for (const c of (batch?.custom_skills as any[]) ?? []) labels.set(c.code, c.label);
    const order = new Map(skills.map((s) => [s.code, s.sort_order]));
    const scores = [...a.assessment_scores]
      .sort(
        (x: any, y: any) =>
          (order.get(x.skill_code) ?? 999) - (order.get(y.skill_code) ?? 999) ||
          x.skill_code.localeCompare(y.skill_code),
      )
      .map((s: any) => ({
        skillCode: s.skill_code,
        label: labels.get(s.skill_code) ?? s.skill_code,
        score: s.score,
        previous: prev.get(s.skill_code) ?? null,
        delta: prev.has(s.skill_code) ? s.score - prev.get(s.skill_code)! : null,
        isCustom: s.is_custom,
      }));
    return {
      id: a.id,
      sportCode: a.sport_code,
      coach: coachMini,
      periodMonth: a.period_month.toISOString().slice(0, 10),
      createdAt: a.created_at.toISOString(),
      note: a.note ?? null,
      scores,
    };
  }

  private async coachMini(coach: any) {
    return {
      id: coach.id,
      displayName: coach.display_name,
      initials: coach.display_name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w: string) => w[0].toUpperCase())
        .join(''),
      photoUrl: null as string | null,
    };
  }

  async create(user: AuthUser, raw: unknown) {
    const b = parse(inputSchema, raw);
    const coach = await this.coachOf(user);
    const player = await this.playerModel.findOne({ where: { id: b.playerId, deleted_at: null } });
    if (!player || !(await this.players.coachHasRelationship(coach.id, player.id)))
      throw new AppError('NOT_FOUND', 'Player not found', 404); // BR-03
    if (!(await this.coachSportModel.findOne({ where: { coach_id: coach.id, sport_code: b.sportCode } })))
      throw new AppError('VALIDATION_FAILED', 'You do not coach this sport', 422, [
        { field: 'sportCode', message: 'not on your profile' },
      ]);
    let custom: { code: string; label: string }[] = [];
    if (b.batchId) {
      const batch = await this.batchModel.findOne({
        where: { id: b.batchId, coach_id: coach.id, sport_code: b.sportCode },
      });
      if (!batch)
        throw new AppError('VALIDATION_FAILED', 'Batch not found for this sport', 422, [
          { field: 'batchId', message: 'unknown batch' },
        ]);
      custom = ((batch.custom_skills as any[]) ?? []).map((c) => ({ code: c.code, label: c.label }));
    }
    const skills = await this.sportSkillModel.findAll({ where: { sport_code: b.sportCode, active: true } });
    const tmpl = new Map(skills.map((s) => [s.code, s]));
    const cust = new Set(custom.map((c) => c.code));
    const errors: { field: string; message: string }[] = [];
    const seen = new Set<string>();
    for (const s of b.scores) {
      if (seen.has(s.skillCode)) errors.push({ field: 'scores.skillCode', message: `${s.skillCode} given twice` });
      seen.add(s.skillCode);
      if (!tmpl.has(s.skillCode) && !cust.has(s.skillCode))
        errors.push({ field: 'scores.skillCode', message: `${s.skillCode} is not a skill of this sport or batch` });
    }
    for (const s of skills)
      if (!s.optional && !seen.has(s.code)) errors.push({ field: 'scores', message: `${s.code} is required` });
    if (errors.length) throw new AppError('VALIDATION_FAILED', 'Invalid assessment', 422, errors);

    const month = this.monthStart();
    const now = this.clock.now();
    const key = { player_id: player.id, sport_code: b.sportCode, coach_id: coach.id, period_month: month };
    const existing = await this.assessmentModel.findOne({ where: key });
    const id = existing?.id ?? newId();
    await this.sequelize.transaction(async (tx) => {
      if (existing) {
        await this.assessmentModel.update(
          { note: b.note ?? null, batch_id: b.batchId ?? existing.batch_id, updated_at: now },
          { where: { id }, transaction: tx },
        );
        await this.assessmentScoreModel.destroy({ where: { assessment_id: id }, transaction: tx });
      } else {
        await this.assessmentModel.create(
          {
            id,
            player_id: player.id,
            coach_id: coach.id,
            sport_code: b.sportCode,
            batch_id: b.batchId ?? null,
            period_month: month,
            note: b.note ?? null,
            created_at: now,
            updated_at: now,
          },
          { transaction: tx },
        );
      }
      await this.assessmentScoreModel.bulkCreate(
        b.scores.map((s) => ({
          assessment_id: id,
          skill_code: s.skillCode,
          score: s.score,
          is_custom: !tmpl.has(s.skillCode),
        })),
        { transaction: tx },
      );
    });
    await this.ratings.recompute(player.id, b.sportCode);
    await this.badges.evaluate(player.id, b.sportCode);
    await this.notifications
      .notify({
        userId: player.owner_user_id,
        event: 'ASSESSMENT_NEW',
        title: `${player.first_name} has a new assessment`,
        body: `${coach.display_name} updated the progress score.`,
        deepLink: `whistleup://players/${player.id}/sports/${b.sportCode}`,
      })
      .catch(() => undefined);
    return this.dto(
      await this.assessmentModel.findOne({
        where: { id },
        include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
        rejectOnEmpty: true,
      }),
      await this.coachMini(coach),
    );
  }

  async list(user: AuthUser, playerId: string, sportCode: string | undefined, page: PageParams) {
    if (!sportCode)
      throw new AppError('VALIDATION_FAILED', 'sportCode is required', 400, [
        { field: 'sportCode', message: 'required' },
      ]);
    await this.players.access(user, playerId);
    const c = page.cursor;
    const rows = await this.assessmentModel.findAll({
      where: {
        player_id: playerId,
        sport_code: sportCode,
        ...(c
          ? {
              [Op.or]: [
                { period_month: { [Op.lt]: new Date(c.m) } },
                { period_month: new Date(c.m), id: { [Op.lt]: c.id } },
              ],
            }
          : {}),
      },
      include: [
        { model: AssessmentScore, as: 'assessment_scores', separate: true },
        { model: Coach, as: 'coaches' },
      ],
      order: [
        ['period_month', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: page.limit + 1,
    });
    const p = buildPage(rows, page.limit, (r) => ({ m: r.period_month.toISOString(), id: r.id }));
    return {
      items: await Promise.all(p.items.map(async (a) => this.dto(a, await this.coachMini(a.coaches)))),
      nextCursor: p.nextCursor,
    };
  }

  /** latest assessment dto for the summary */
  async latestDto(playerId: string, sportCode: string) {
    const a = await this.assessmentModel.findOne({
      where: { player_id: playerId, sport_code: sportCode },
      include: [
        { model: AssessmentScore, as: 'assessment_scores', separate: true },
        { model: Coach, as: 'coaches' },
      ],
      order: [
        ['period_month', 'DESC'],
        ['updated_at', 'DESC'],
      ],
    });
    return a ? this.dto(a, await this.coachMini(a.coaches)) : null;
  }

  /** US-ASSESS-02: players with an ACTIVE enrolment, >=4 attended sessions in that sport, no assessment by this coach this month. */
  async dueFor(
    coachId: string,
  ): Promise<{ playerId: string; sportCode: string; batchTitle: string; status: string }[]> {
    const month = this.monthStart();
    const enr = await this.enrolmentModel.findAll({
      where: { status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] }, '$batches.coach_id$': coachId },
      include: [{ model: Batch, as: 'batches', attributes: ['sport_code', 'title'] }],
    });
    const out: { playerId: string; sportCode: string; batchTitle: string; status: string }[] = [];
    const seen = new Set<string>();
    for (const e of enr) {
      const k = `${e.player_id}:${e.batches.sport_code}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const [done, attended] = await Promise.all([
        this.assessmentModel.count({
          where: { player_id: e.player_id, sport_code: e.batches.sport_code, coach_id: coachId, period_month: month },
        }),
        this.ratings.attendedCount(e.player_id, e.batches.sport_code),
      ]);
      if (!done && attended >= 4)
        out.push({
          playerId: e.player_id,
          sportCode: e.batches.sport_code,
          batchTitle: e.batches.title,
          status: e.status,
        });
    }
    return out;
  }
}
