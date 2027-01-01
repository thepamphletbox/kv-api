import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { STORAGE, Storage } from '../../provider/storage/storage';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { AppError } from '../../common/problem';
import { istDateOf } from '../../domain/time';
import { dateStr } from '../me/presenters';
import { PlayersService } from '../players/players.service';
import { AssessmentsService } from './assessments.service';
import { RatingsService } from './ratings.service';
import {
  Assessment,
  Attendance,
  Badge,
  Batch,
  City,
  Coach,
  Enrolment,
  Player,
  PlayerBadge,
  PlayerRating,
  Session,
  SessionParticipant,
  Sport,
  User,
} from '../../models';

export const AGE_BANDS: { code: string; under: number | null }[] = [
  { code: 'U12', under: 12 },
  { code: 'U14', under: 14 },
  { code: 'U16', under: 16 },
  { code: 'U18', under: 18 },
  { code: 'U23', under: 23 },
  { code: 'OPEN', under: null },
];
export const bandOf = (age: number) => AGE_BANDS.find((b) => b.under == null || age < b.under)!;

/** US-PLAYER-01 per-sport summary (S07). */
@Injectable()
export class PlayerSummaryService {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(City) private readonly cityModel: typeof City,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(PlayerBadge) private readonly playerBadgeModel: typeof PlayerBadge,
    @InjectModel(PlayerRating) private readonly playerRatingModel: typeof PlayerRating,
    @InjectModel(SessionParticipant) private readonly sessionParticipantModel: typeof SessionParticipant,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly clock: Clock,
    private readonly players: PlayersService,
    private readonly ratings: RatingsService,
    private readonly assessments: AssessmentsService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  async get(user: AuthUser, playerId: string, sportCode: string) {
    const { player } = await this.players.access(user, playerId);
    if (!(await this.sportModel.findOne({ where: { code: sportCode } })))
      throw new AppError('NOT_FOUND', 'Sport not found', 404);
    const now = this.clock.now();
    const monthStart = new Date(`${istDateOf(now).slice(0, 7)}-01T00:00:00+05:30`);
    const [rating, attended, hasAssessment, latest, monthPresent, monthHeld, enrol, badges] = await Promise.all([
      this.playerRatingModel.findOne({ where: { player_id: playerId, sport_code: sportCode } }),
      this.ratings.attendedCount(playerId, sportCode),
      this.assessmentModel.count({ where: { player_id: playerId, sport_code: sportCode } }),
      this.assessments.latestDto(playerId, sportCode),
      this.attendanceModel.count({
        where: {
          player_id: playerId,
          status: 'PRESENT',
          '$sessions.sport_code$': sportCode,
          '$sessions.starts_at$': { [Op.gte]: monthStart, [Op.lte]: now },
        },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
      }),
      this.sessionParticipantModel.count({
        where: {
          player_id: playerId,
          '$sessions.sport_code$': sportCode,
          '$sessions.status$': { [Op.ne]: 'CANCELLED' },
          '$sessions.starts_at$': { [Op.gte]: monthStart, [Op.lte]: now },
        },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
      }),
      this.enrolmentModel.findOne({
        where: {
          player_id: playerId,
          '$batches.sport_code$': sportCode,
          status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE', 'PENDING_PAYMENT'] },
        },
        include: [{ model: Batch, as: 'batches', include: [{ model: Coach, as: 'coaches' }] }],
        order: [['created_at', 'DESC']],
      }),
      this.playerBadgeModel.findAll({
        where: { player_id: playerId, [Op.or]: [{ sport_code: sportCode }, { sport_code: null }] },
        include: [{ model: Badge, as: 'badges' }],
        order: [['awarded_at', 'DESC']],
      }),
    ]);
    let coach = enrol?.batches.coaches ?? null;
    if (!coach && latest) coach = await this.coachModel.findOne({ where: { id: latest.coach.id } });
    const value = rating?.rating ?? null;
    const yearStart = new Date(`${istDateOf(now).slice(0, 4)}-01-01T00:00:00+05:30`);
    const [progressPrevious, progressMax, sessionsCompletedYtd] = await Promise.all([
      this.ratings.previousRating(playerId, sportCode),
      this.ratings.progressMax(),
      this.attendanceModel.count({
        where: {
          player_id: playerId,
          status: 'PRESENT',
          '$sessions.sport_code$': sportCode,
          '$sessions.starts_at$': { [Op.gte]: yearStart, [Op.lte]: now },
        },
        include: [{ model: Session, as: 'sessions', attributes: [] }],
      }),
    ]);
    const rank = value == null ? null : await this.rank(player, sportCode, value, now);
    const eligibility = { attendedSessions: attended, hasAssessment: hasAssessment > 0 };
    return {
      sportCode,
      progressScore: value,
      progressPrevious,
      progressMax,
      sessionsCompletedYtd,
      progressProvisional: true,
      progressEligibility: eligibility,
      progressRank: rank,
      // deprecated aliases (D-80), kept for older clients
      rating: value,
      ratingProvisional: true,
      ratingEligibility: eligibility,
      rank,
      attendanceThisMonth: { attended: monthPresent, held: Math.max(monthHeld, monthPresent) },
      ...(coach
        ? {
            currentCoach: {
              id: coach.id,
              displayName: coach.display_name,
              initials: coach.display_name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w: string) => w[0].toUpperCase())
                .join(''),
              photoUrl: coach.photo_key ? await this.storage.presignGet(coach.photo_key) : null,
            },
          }
        : {}),
      ...(latest ? { latestAssessment: latest } : {}),
      badges: badges.map((b) => ({ code: b.badge_code, label: b.badges.label, awardedAt: b.awarded_at.toISOString() })),
    };
  }

  /** rank within the player's state, gender and age band (BR-23 segment); null without a state */
  private async rank(player: any, sportCode: string, rating: number, now: Date) {
    const cityId =
      player.city_id ??
      (await this.userModel.findOne({ attributes: ['city_id'], where: { id: player.owner_user_id } }))?.city_id;
    const city = cityId ? await this.cityModel.findOne({ where: { id: cityId } }) : null;
    if (!city) return null;
    const age = ageOn(dateStr(player.dob), now);
    const band = bandOf(age);
    const bornAfter =
      band.under == null ? new Date('1900-01-01') : new Date(now.getTime() - band.under * 365.25 * 86_400_000);
    const better = await this.playerRatingModel.count({
      where: {
        sport_code: sportCode,
        rating: { [Op.gt]: rating },
        '$players.deleted_at$': null,
        '$players.gender$': player.gender,
        '$players.dob$': { [Op.gt]: bornAfter },
        [Op.or]: [
          { '$players.cities.state$': city.state },
          { '$players.city_id$': null, '$players.users.cities.state$': city.state },
        ],
      },
      include: [
        {
          model: Player,
          as: 'players',
          attributes: [],
          include: [
            { model: City, as: 'cities', attributes: [] },
            { model: User, as: 'users', attributes: [], include: [{ model: City, as: 'cities', attributes: [] }] },
          ],
        },
      ],
    });
    return {
      rank: better + 1,
      scope: 'STATE',
      scopeLabel: city.state,
      segmentLabel: `${player.gender === 'FEMALE' ? 'Women' : 'Men'} ${band.code === 'OPEN' ? 'Open' : band.code.replace('U', 'U-')}`,
    };
  }
}
