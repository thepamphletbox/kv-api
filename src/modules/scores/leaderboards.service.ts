import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, literal } from 'sequelize';
import { STORAGE, Storage } from '../../provider/storage/storage';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { encodeCursor, PageParams } from '../../common/pagination';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { dateStr } from '../me/presenters';
import { bandOf } from '../assessments/summary.service';
import {
  Academy,
  Batch,
  Booking,
  City,
  Coach,
  CoachScore,
  Consent,
  Enrolment,
  LeaderboardSnapshot,
  Player,
  PlayerCareerStats,
  PlayerRating,
  Sport,
  User,
  Venue,
} from '../../models';

/** the scored coach is verified in the sport of the score */
const VERIFIED_IN_SPORT = literal(
  `EXISTS (SELECT 1 FROM coach_sports v WHERE v.coach_id = "CoachScore"."coach_id"
     AND v.sport_code = "CoachScore"."sport_code" AND v.status = 'VERIFIED')`,
);

const DAY = 86_400_000;
const querySchema = z.object({
  type: z.enum(['COACH', 'PLAYER', 'PROGRESS', 'ACADEMY']),
  sportCode: z.string().min(2).max(40),
  scope: z.enum(['CITY', 'STATE', 'INDIA']),
  cityId: z.string().uuid().optional(),
  state: z.string().min(2).max(60).optional(),
  gender: z.enum(['MALE', 'FEMALE']).optional(),
  ageBand: z.enum(['U12', 'U14', 'U16', 'U18', 'U23', 'OPEN']).optional(),
});
type Type = 'COACH' | 'PLAYER' | 'PROGRESS' | 'ACADEMY';
type Scope = 'CITY' | 'STATE' | 'INDIA';
interface Entity {
  id: string;
  score: number;
  cityId: string | null;
  cityName: string | null;
  state: string | null;
  gender?: 'MALE' | 'FEMALE';
  band?: string;
  name: string;
  initials: string;
  avatarKey: string | null;
  subtitle: string;
  isPrivate: boolean;
  /** user ids that count as "mine" for pinning */ related: string[];
}
const FORMULA: Record<Type, string> = {
  COACH: 'Coach Score (0-1000) blends reviews, student retention, skill improvement, verification and response time.',
  PLAYER:
    'Player rating is Elo-style from confirmed matches: start 1000, provisional until 10 rated matches. Players appear after 5 rated matches.',
  PROGRESS: 'Provisional Progress score = 1000 + 175 x (average skill - 5), adjusted for verification and attendance.',
  ACADEMY: 'Academy score is the mean Coach Score of its verified coaches in this sport (minimum 2 coaches).',
};
const initialsOf = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
/** snapshots keep the legacy enum value PLAYER for the progress board (no enum migration) */
const dbType = (t: Type) =>
  (t === 'PROGRESS' ? 'PLAYER' : t === 'PLAYER' ? 'PLAYER_RATING' : t) as
    'COACH' | 'PLAYER' | 'ACADEMY' | 'PLAYER_RATING';
export const segmentKey = (g?: string, b?: string) => `${g ? g[0] : 'ALL'}:${b ?? 'ALL'}`;

/** US-RANK-01: live boards from nightly scores; rankChange compares with the last Monday snapshot (BR-23). */
@Injectable()
export class LeaderboardsService {
  constructor(
    @InjectModel(Academy) private readonly academyModel: typeof Academy,
    @InjectModel(Booking) private readonly bookingModel: typeof Booking,
    @InjectModel(City) private readonly cityModel: typeof City,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(CoachScore) private readonly coachScoreModel: typeof CoachScore,
    @InjectModel(Consent) private readonly consentModel: typeof Consent,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(LeaderboardSnapshot) private readonly leaderboardSnapshotModel: typeof LeaderboardSnapshot,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(PlayerCareerStats) private readonly playerCareerStatsModel: typeof PlayerCareerStats,
    @InjectModel(PlayerRating) private readonly playerRatingModel: typeof PlayerRating,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly clock: Clock,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  // ---------- entity sets ----------
  private async coaches(sport: string): Promise<Entity[]> {
    const now = this.clock.now();
    const since = new Date(now.getTime() - 30 * DAY);
    const rows = await this.coachScoreModel.findAll({
      where: {
        sport_code: sport,
        review_count: { [Op.gte]: 3 },
        '$coaches.users.is_suspended$': false,
        '$coaches.users.deleted_at$': null,
        [Op.and]: VERIFIED_IN_SPORT,
      },
      include: [
        {
          model: Coach,
          as: 'coaches',
          include: [
            { model: User, as: 'users' },
            {
              model: Venue,
              as: 'venues',
              separate: true,
              include: [{ model: City, as: 'cities' }],
              order: [['created_at', 'ASC']],
              limit: 1,
            },
          ],
        },
      ],
    });
    const out: Entity[] = [];
    for (const r of rows) {
      const [enr, bk] = await Promise.all([
        this.enrolmentModel.findAll({
          attributes: ['player_id'],
          where: {
            status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] },
            '$batches.coach_id$': r.coach_id,
            '$batches.sport_code$': sport,
          },
          include: [{ model: Batch, as: 'batches', attributes: [] }],
        }),
        this.bookingModel.findAll({
          attributes: ['player_id'],
          where: {
            coach_id: r.coach_id,
            type: 'ONE_ON_ONE',
            status: { [Op.in]: ['CONFIRMED', 'COMPLETED'] },
            created_at: { [Op.gte]: since },
          },
        }),
      ]);
      const students = new Set([...enr.map((e) => e.player_id), ...bk.map((b) => b.player_id)]);
      if (students.size < 3) continue; // BR-21
      const c = r.coaches;
      const city = c.venues[0]?.cities ?? null;
      out.push({
        id: c.id,
        score: r.score,
        cityId: city?.id ?? null,
        cityName: city?.name ?? null,
        state: city?.state ?? null,
        name: c.display_name,
        initials: initialsOf(c.display_name),
        avatarKey: c.photo_key,
        subtitle: `${students.size} student${students.size === 1 ? '' : 's'}`,
        isPrivate: false,
        related: [c.user_id],
      });
    }
    return out;
  }

  private async players(sport: string): Promise<Entity[]> {
    const rows = await this.playerRatingModel.findAll({
      where: { sport_code: sport, rating: { [Op.ne]: null }, '$players.deleted_at$': null },
      include: [
        {
          model: Player,
          as: 'players',
          include: [
            { model: City, as: 'cities' },
            { model: User, as: 'users', include: [{ model: City, as: 'cities' }] },
          ],
        },
      ],
    });
    return this.playerEntities(rows.map((r) => ({ players: r.players, score: r.rating! })));
  }
  /** Phase 2 Player rating board: Elo from confirmed matches, minimum 5 rated matches */
  private async ratingPlayers(sport: string): Promise<Entity[]> {
    const rows = await this.playerCareerStatsModel.findAll({
      where: { sport_code: sport, rated_matches: { [Op.gte]: 5 }, '$players.deleted_at$': null },
      include: [
        {
          model: Player,
          as: 'players',
          include: [
            { model: City, as: 'cities' },
            { model: User, as: 'users', include: [{ model: City, as: 'cities' }] },
          ],
        },
      ],
    });
    return this.playerEntities(rows.map((r) => ({ players: r.players, score: Math.round(r.rating) })));
  }
  private async playerEntities(rows: { players: any; score: number }[]): Promise<Entity[]> {
    const now = this.clock.now();
    const ids = rows.map((r) => r.players.id);
    const consents = await this.consentModel.findAll({
      where: { player_id: { [Op.in]: ids }, type: 'LEADERBOARD_PUBLIC' },
      order: [['created_at', 'DESC']],
    });
    return rows.map((r) => {
      const p = r.players;
      const city = p.cities ?? p.users.cities ?? null;
      const age = ageOn(dateStr(p.dob), now);
      const publicOk = consents.find((c) => c.player_id === p.id)?.granted === true;
      const priv = age < 18 && !publicOk; // BR-24
      const name = priv ? 'Private player' : `${p.first_name} ${p.last_name.charAt(0)}.`;
      const band = bandOf(age).code;
      return {
        id: p.id,
        score: r.score,
        cityId: city?.id ?? null,
        cityName: city?.name ?? null,
        state: city?.state ?? null,
        gender: p.gender as any,
        band,
        name,
        initials: priv ? '?' : initialsOf(`${p.first_name} ${p.last_name}`),
        avatarKey: priv ? null : p.avatar_key,
        subtitle: priv
          ? ''
          : `${city?.name ?? ''}${city && band ? ' · ' : ''}${band === 'OPEN' ? 'Open' : band.replace('U', 'U-')}`,
        isPrivate: priv,
        related: [p.owner_user_id],
      };
    });
  }

  private async academies(sport: string): Promise<Entity[]> {
    const acs = await this.academyModel.findAll({ include: [{ model: City, as: 'cities' }] });
    const scores = await this.coachScoreModel.findAll({
      where: {
        sport_code: sport,
        '$coaches.academy_id$': { [Op.ne]: null },
        [Op.and]: VERIFIED_IN_SPORT,
      },
      include: [{ model: Coach, as: 'coaches' }],
    });
    const out: Entity[] = [];
    for (const a of acs) {
      const mine = scores.filter((s) => s.coaches.academy_id === a.id);
      if (mine.length < 2) continue;
      out.push({
        id: a.id,
        score: Math.round(mine.reduce((x, s) => x + s.score, 0) / mine.length),
        cityId: a.city_id,
        cityName: a.cities?.name ?? null,
        state: a.cities?.state ?? null,
        name: a.name,
        initials: initialsOf(a.name),
        avatarKey: a.logo_key,
        subtitle: `${mine.length} coaches`,
        isPrivate: false,
        related: [a.admin_user_id, ...mine.map((m) => m.coaches.user_id)],
      });
    }
    return out;
  }

  private entities(type: Type, sport: string) {
    return type === 'COACH'
      ? this.coaches(sport)
      : type === 'PROGRESS'
        ? this.players(sport)
        : type === 'PLAYER'
          ? this.ratingPlayers(sport)
          : this.academies(sport);
  }

  private static filter(es: Entity[], scope: Scope, scopeValue: string | null, gender?: string, band?: string) {
    return es.filter(
      (e) =>
        (scope === 'CITY' ? e.cityId === scopeValue : scope === 'STATE' ? e.state === scopeValue : true) &&
        (!gender || e.gender === gender) &&
        (!band || e.band === band),
    );
  }
  /** competition ranking: equal scores share a rank */
  private static rank(es: Entity[]) {
    const s = [...es].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return s.map((e) => ({ e, rank: 1 + s.filter((x) => x.score > e.score).length }));
  }

  // ---------- API ----------
  async get(user: AuthUser, q0: Record<string, any>, page: PageParams) {
    const q = parse(querySchema, {
      type: q0.type,
      sportCode: q0.sportCode,
      scope: q0.scope,
      cityId: q0.cityId || undefined,
      state: q0.state || undefined,
      gender: q0.gender || undefined,
      ageBand: q0.ageBand || undefined,
    });
    if (!(await this.sportModel.findOne({ where: { code: q.sportCode } })))
      throw new AppError('NOT_FOUND', 'Sport not found', 404);
    if (q.type !== 'PROGRESS' && q.type !== 'PLAYER' && (q.gender || q.ageBand))
      throw new AppError('VALIDATION_FAILED', 'gender and ageBand apply to player boards only', 400, [
        { field: q.gender ? 'gender' : 'ageBand', message: 'players only' },
      ]);
    const me = await this.userModel.findOne({ where: { id: user.id }, include: [{ model: City, as: 'cities' }] });
    let scopeValue: string | null = null;
    let scopeLabel = 'India';
    if (q.scope === 'CITY') {
      const id = q.cityId ?? me?.city_id;
      const city = id ? await this.cityModel.findOne({ where: { id } }) : null;
      if (!city)
        throw new AppError('VALIDATION_FAILED', 'cityId is required for city boards', 400, [
          { field: 'cityId', message: 'required' },
        ]);
      scopeValue = city.id;
      scopeLabel = city.name;
    } else if (q.scope === 'STATE') {
      const st = q.state ?? me?.cities?.state;
      if (!st)
        throw new AppError('VALIDATION_FAILED', 'state is required for state boards', 400, [
          { field: 'state', message: 'required' },
        ]);
      scopeValue = st;
      scopeLabel = st;
    }
    const all = await this.entities(q.type, q.sportCode);
    const ranked = LeaderboardsService.rank(LeaderboardsService.filter(all, q.scope, scopeValue, q.gender, q.ageBand));
    const segment = q.type === 'PROGRESS' || q.type === 'PLAYER' ? segmentKey(q.gender, q.ageBand) : 'ALL';
    const snap = await this.leaderboardSnapshotModel.findOne({
      where: {
        type: dbType(q.type),
        sport_code: q.sportCode,
        scope: q.scope,
        scope_value: scopeValue,
        segment,
        taken_at: { [Op.lte]: this.clock.now() },
      },
      order: [['taken_at', 'DESC']],
    });
    const before = new Map<string, number>(((snap?.entries as any[]) ?? []).map((x) => [x.entityId, x.rank]));
    const beforeScore = new Map<string, number>(
      ((snap?.entries as any[]) ?? []).filter((x) => typeof x.score === 'number').map((x) => [x.entityId, x.score]),
    );

    const mineIds = await this.mine(user.id, q.type, q.sportCode);
    const mkEntry = async ({ e, rank }: { e: Entity; rank: number }) => ({
      rank,
      rankChange: before.has(e.id) ? before.get(e.id)! - rank : 0,
      ratingChange:
        (q.type === 'PROGRESS' || q.type === 'PLAYER') && beforeScore.has(e.id) && typeof e.score === 'number'
          ? Math.round((e.score - beforeScore.get(e.id)!) * 100) / 100
          : null,
      entityId: e.id,
      displayName: e.name,
      initials: e.initials,
      avatarUrl: e.avatarKey ? await this.storage.presignGet(e.avatarKey) : null,
      subtitle: e.subtitle,
      score: e.score,
      isPrivate: e.isPrivate,
      isMe: mineIds.has(e.id),
    });
    const offset = page.cursor?.o ? Number(page.cursor.o) : 0;
    const slice = ranked.slice(offset, offset + page.limit);
    const mineRow = ranked.find((r) => mineIds.has(r.e.id));
    return {
      type: q.type,
      sportCode: q.sportCode,
      scopeLabel,
      snapshotAt: (snap?.taken_at ?? this.clock.now()).toISOString(),
      formulaNote: FORMULA[q.type],
      me: mineRow ? await mkEntry(mineRow) : null,
      items: await Promise.all(slice.map(mkEntry)),
      nextCursor: offset + page.limit < ranked.length ? encodeCursor({ o: offset + page.limit }) : null,
    };
  }

  /** entity ids that belong to the caller (own coach/player/academy) or to the people they train with / their children's coaches */
  private async mine(userId: string, type: Type, sport: string): Promise<Set<string>> {
    const ids = new Set<string>();
    const [coach, players, academies] = await Promise.all([
      this.coachModel.findOne({ where: { user_id: userId } }),
      this.playerModel.findAll({ attributes: ['id'], where: { owner_user_id: userId, deleted_at: null } }),
      this.academyModel.findAll({ attributes: ['id'], where: { admin_user_id: userId } }),
    ]);
    if (type === 'PROGRESS' || type === 'PLAYER') players.forEach((p) => ids.add(p.id));
    if (type === 'COACH') {
      if (coach) ids.add(coach.id);
      const e = await this.enrolmentModel.findAll({
        attributes: [],
        where: {
          player_id: { [Op.in]: players.map((p) => p.id) },
          status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE'] },
          '$batches.sport_code$': sport,
        },
        include: [{ model: Batch, as: 'batches', attributes: ['coach_id'] }],
      });
      e.forEach((x) => ids.add(x.batches.coach_id));
    }
    if (type === 'ACADEMY') {
      academies.forEach((a) => ids.add(a.id));
      if (coach) {
        const c = await this.coachModel.findOne({ where: { id: coach.id } });
        if (c?.academy_id) ids.add(c.academy_id);
      }
    }
    return ids;
  }

  /** Player rating ranks of one player on the city, state and India boards (each ranked separately) */
  async playerRanks(playerId: string, sport: string, city: { cityId: string; cityName: string; state: string } | null) {
    const all = await this.ratingPlayers(sport);
    const one = (scope: Scope, value: string | null, label: string) => {
      const ranked = LeaderboardsService.rank(LeaderboardsService.filter(all, scope, value));
      const me = ranked.find((r) => r.e.id === playerId);
      return me ? { rank: me.rank, of: ranked.length, label } : null;
    };
    return {
      city: city ? one('CITY', city.cityId, city.cityName) : null,
      state: city ? one('STATE', city.state, city.state) : null,
      india: one('INDIA', null, 'India'),
    };
  }

  // ---------- weekly snapshots (Monday 00:00 IST) ----------
  async snapshotAll(opts: { sportCode?: string } = {}) {
    const now = this.clock.now();
    const sports = await this.sportModel.findAll({
      attributes: ['code'],
      where: opts.sportCode ? { code: opts.sportCode } : { enabled: true },
    });
    let rows = 0;
    for (const s of sports) {
      for (const type of ['COACH', 'PROGRESS', 'PLAYER', 'ACADEMY'] as Type[]) {
        const all = await this.entities(type, s.code);
        if (!all.length) continue;
        const groups = new Map<string, { scope: Scope; value: string | null; seg: string; g?: string; b?: string }>();
        const add = (scope: Scope, value: string | null, g?: string, b?: string) =>
          groups.set(`${scope}|${value}|${segmentKey(g, b)}`, {
            scope,
            value,
            seg: type === 'PROGRESS' || type === 'PLAYER' ? segmentKey(g, b) : 'ALL',
            g,
            b,
          });
        for (const e of all) {
          const scopes: [Scope, string | null][] = [['INDIA', null]];
          if (e.cityId) scopes.push(['CITY', e.cityId]);
          if (e.state) scopes.push(['STATE', e.state]);
          for (const [sc, v] of scopes) {
            if (type !== 'PROGRESS' && type !== 'PLAYER') {
              add(sc, v);
              continue;
            }
            for (const g of [undefined, e.gender]) for (const b of [undefined, e.band]) add(sc, v, g, b);
          }
        }
        for (const grp of groups.values()) {
          const ranked = LeaderboardsService.rank(LeaderboardsService.filter(all, grp.scope, grp.value, grp.g, grp.b));
          if (!ranked.length) continue;
          await this.leaderboardSnapshotModel.create({
            id: newId(),
            type: dbType(type),
            sport_code: s.code,
            scope: grp.scope,
            scope_value: grp.value,
            segment: grp.seg,
            taken_at: now,
            entries: ranked.map((r) => ({ entityId: r.e.id, rank: r.rank, score: r.e.score })),
          });
          rows++;
        }
      }
    }
    return rows;
  }
}
