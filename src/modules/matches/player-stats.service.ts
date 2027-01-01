import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes, fn, col, literal } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { AWARDS } from '../../domain/vb-awards';
import { PROVISIONAL_MATCHES } from '../../domain/match-rating';
import { dateStr } from '../me/presenters';
import { LeaderboardsService } from '../scores/leaderboards.service';
import { MatchViewService } from './match-view.service';
import {
  City,
  Follow,
  Match,
  MatchAward,
  MatchGame,
  MatchSidePlayer,
  Player,
  PlayerCareerStats,
  PlayerMatchStats,
  Sport,
  User,
  VbMatchStats,
} from '../../models';

const VB_SUMS = ['kills', 'aces', 'blocks', 'digs', 'assists', 'attack_errors'] as const;

const sportQ = z.object({ sportCode: z.string().min(2).max(40), vsPlayerId: z.string().uuid().optional() });
const searchQ = z.object({ q: z.string().trim().min(2).max(60), sportCode: z.string().max(40).optional() });
export const MIN_BOARD_MATCHES = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PlayerStatsService {
  constructor(
    @InjectModel(Follow) private readonly followModel: typeof Follow,
    @InjectModel(MatchAward) private readonly matchAwardModel: typeof MatchAward,
    @InjectModel(MatchGame) private readonly matchGameModel: typeof MatchGame,
    @InjectModel(MatchSidePlayer) private readonly matchSidePlayerModel: typeof MatchSidePlayer,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(PlayerCareerStats) private readonly playerCareerStatsModel: typeof PlayerCareerStats,
    @InjectModel(PlayerMatchStats) private readonly playerMatchStatsModel: typeof PlayerMatchStats,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(User) private readonly userModel: typeof User,
    @InjectModel(VbMatchStats) private readonly vbMatchStatsModel: typeof VbMatchStats,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly view: MatchViewService,
    private readonly boards: LeaderboardsService,
  ) {}

  /** BR-24: a minor's stats are visible to the owner, or to everyone with LEADERBOARD_PUBLIC consent */
  private async visiblePlayer(user: AuthUser, id: string) {
    const p = await this.playerModel.findOne({
      where: { id, deleted_at: null },
      include: [
        { model: City, as: 'cities' },
        { model: User, as: 'users', include: [{ model: City, as: 'cities' }] },
      ],
    });
    if (!p) throw new AppError('NOT_FOUND', 'Player not found', 404);
    const minor = ageOn(dateStr(p.dob), this.clock.now()) < 18;
    const pub = await this.view.publicSet([p.id]);
    if (minor && p.owner_user_id !== user.id && !pub.has(p.id))
      throw new AppError('NOT_FOUND', 'Player not found', 404);
    return { p, label: this.view.label(p, user.id, pub) };
  }
  private async sport(code: string) {
    if (!(await this.sportModel.findOne({ where: { code } }))) throw new AppError('NOT_FOUND', 'Sport not found', 404);
  }

  async formOf(playerId: string, sportCode?: string) {
    const rows = await this.playerMatchStatsModel.findAll({
      where: {
        player_id: playerId,
        '$matches.status$': 'CONFIRMED',
        '$matches.rated$': true,
        ...(sportCode ? { '$matches.sport_code$': sportCode } : {}),
      },
      include: [{ model: Match, as: 'matches' }],
      order: [
        [{ model: Match, as: 'matches' }, 'confirmed_at', 'DESC'],
        ['match_id', 'DESC'],
      ],
      limit: 5,
    });
    const results = rows.map((r) => (r.won ? 'W' : 'L') as 'W' | 'L');
    return {
      playerId,
      sportCode,
      results,
      winRate: results.length
        ? Math.round((results.filter((x) => x === 'W').length / results.length) * 1000) / 1000
        : 0,
    };
  }

  async career(user: AuthUser, id: string, q0: Record<string, any>) {
    const q = parse(sportQ, { sportCode: q0.sportCode });
    await this.sport(q.sportCode);
    const { p, label } = await this.visiblePlayer(user, id);
    const c = await this.playerCareerStatsModel.findOne({ where: { player_id: id, sport_code: q.sportCode } });
    const matches = c?.matches ?? 0;
    const per = (n: number) => (matches ? Math.round((n / matches) * 100) / 100 : 0);
    const ranked = (c?.rated_matches ?? 0) >= MIN_BOARD_MATCHES;
    const city = p.cities ?? p.users.cities ?? null;
    return {
      playerId: id,
      sportCode: q.sportCode,
      displayName: label.displayName,
      // minors, including teens with their own login, never expose a user id publicly (CC-27, D-204)
      userId:
        p.is_self && ageOn(dateStr(p.dob), this.clock.now()) >= 18 && p.users?.age_status === 'ADULT'
          ? p.owner_user_id
          : null,
      rating: c && c.rated_matches > 0 ? Math.round(c.rating) : null,
      provisional: (c?.rated_matches ?? 0) < PROVISIONAL_MATCHES,
      ratedMatches: c?.rated_matches ?? 0,
      matches,
      wins: c?.wins ?? 0,
      losses: c?.losses ?? 0,
      winRate: matches ? Math.round(((c?.wins ?? 0) / matches) * 1000) / 1000 : 0,
      gamesFor: c?.games_for ?? 0,
      gamesAgainst: c?.games_against ?? 0,
      pointsFor: c?.points_for ?? 0,
      pointsAgainst: c?.points_against ?? 0,
      perMatch: {
        smashes: per(c?.smashes ?? 0),
        unforcedErrors: per(c?.unforced_errors ?? 0),
        serviceFaults: per(c?.service_faults ?? 0),
      },
      ranks: ranked
        ? await this.boards.playerRanks(
            id,
            q.sportCode,
            city ? { cityId: city.id, cityName: city.name, state: city.state } : null,
          )
        : { city: null, state: null, india: null },
      form: await this.formOf(id, q.sportCode),
      ...(q.sportCode === 'VOLLEYBALL' ? await this.vbCareer(id) : {}),
    };
  }

  /** V5 career block (D-186): award counts and rally-stat totals over confirmed DETAILED matches */
  private async vbCareer(playerId: string) {
    const q = {
      where: { player_id: playerId, '$matches.status$': 'CONFIRMED' },
      include: [{ model: Match, as: 'matches', attributes: [] }],
    };
    const [aw, st] = await Promise.all([
      this.matchAwardModel.findAll({
        ...q,
        attributes: ['award', [fn('COUNT', col('*')), 'n']],
        group: ['award'],
        raw: true,
      }) as unknown as Promise<{ award: string; n: number }[]>,
      this.vbMatchStatsModel.findAll({ ...q, attributes: [...VB_SUMS] }),
    ]);
    const awards: Record<string, number> = Object.fromEntries(AWARDS.map((a) => [a, 0]));
    for (const a of aw) awards[a.award] = a.n;
    const sum = (k: (typeof VB_SUMS)[number]) => st.reduce((t, r) => t + r[k], 0);
    return {
      awards,
      volleyball: {
        detailedMatches: st.length,
        kills: sum('kills'),
        aces: sum('aces'),
        blocks: sum('blocks'),
        digs: sum('digs'),
        assists: sum('assists'),
        attackErrors: sum('attack_errors'),
      },
    };
  }

  /** Home Highlights (D-186): awards of the last 14 days for me and the players I follow */
  async highlights(user: AuthUser) {
    const since = new Date(this.clock.now().getTime() - 14 * 86_400_000);
    const followed = (
      await this.followModel.findAll({ attributes: ['target_id'], where: { user_id: user.id, target_type: 'USER' } })
    ).map((f) => f.target_id);
    const rows = await this.matchAwardModel.findAll({
      where: {
        '$matches.status$': 'CONFIRMED',
        '$matches.confirmed_at$': { [Op.gte]: since },
        '$matches.sport_code$': 'VOLLEYBALL',
        '$players.owner_user_id$': { [Op.in]: [user.id, ...followed] },
        '$players.deleted_at$': null,
      },
      include: [
        { model: Player, as: 'players' },
        { model: Match, as: 'matches' },
      ],
      order: [
        [{ model: Match, as: 'matches' }, 'confirmed_at', 'DESC'],
        ['id', 'ASC'],
      ],
      limit: 60,
    });
    const pub = await this.view.publicSet(rows.map((r) => r.player_id));
    const order = AWARDS as readonly string[];
    const items = rows
      .filter((r) => r.players.owner_user_id === user.id || r.matches.visibility !== 'PRIVATE')
      .filter(
        (r) =>
          r.players.owner_user_id === user.id ||
          ageOn(dateStr(r.players.dob), this.clock.now()) >= 18 ||
          pub.has(r.player_id),
      )
      .sort(
        (a, b) =>
          b.matches.confirmed_at!.getTime() - a.matches.confirmed_at!.getTime() ||
          order.indexOf(a.award) - order.indexOf(b.award),
      )
      .slice(0, 20)
      .map((r) => ({
        matchId: r.match_id,
        sportCode: r.matches.sport_code,
        award: r.award,
        playerId: r.player_id,
        displayName: this.view.label(r.players, user.id, pub).displayName,
        isMine: r.players.owner_user_id === user.id,
        at: r.matches.confirmed_at!.toISOString(),
      }));
    return { items, sinceDays: 14 };
  }

  async form(user: AuthUser, id: string, q0: Record<string, any>) {
    const q = parse(sportQ, { sportCode: q0.sportCode });
    await this.sport(q.sportCode);
    await this.visiblePlayer(user, id);
    return this.formOf(id, q.sportCode);
  }

  async h2h(user: AuthUser, id: string, q0: Record<string, any>) {
    const q = parse(sportQ, { sportCode: q0.sportCode, vsPlayerId: q0.vsPlayerId || undefined });
    await this.sport(q.sportCode);
    await this.visiblePlayer(user, id);
    const vsId =
      q.vsPlayerId ??
      (await this.playerModel.findOne({ where: { owner_user_id: user.id, is_self: true, deleted_at: null } }))?.id;
    if (!vsId)
      throw new AppError('VALIDATION_FAILED', 'vsPlayerId is required (you have no player profile)', 400, [
        { field: 'vsPlayerId', message: 'required' },
      ]);
    if (!(await this.playerModel.findOne({ where: { id: vsId, owner_user_id: user.id, deleted_at: null } })))
      throw new AppError('FORBIDDEN', 'vsPlayerId must be one of your players', 403);
    const rows = await this.sequelize.query<{ match_id: string; side_no: number; won: boolean; confirmed_at: Date }>(
      `
      SELECT a.match_id, a.side_no, a.won, m.confirmed_at FROM player_match_stats a
      JOIN player_match_stats b ON b.match_id = a.match_id AND b.player_id = $1::uuid AND b.side_no <> a.side_no
      JOIN matches m ON m.id = a.match_id
      WHERE a.player_id = $2::uuid AND m.status = 'CONFIRMED' AND m.rated AND m.sport_code = $3
      ORDER BY m.confirmed_at DESC, a.match_id DESC`,
      { bind: [vsId, id, q.sportCode], type: QueryTypes.SELECT },
    );
    const games = rows.length
      ? await this.matchGameModel.findAll({
          where: { match_id: { [Op.in]: rows.map((r) => r.match_id) } },
          order: [['game_no', 'ASC']],
        })
      : [];
    let pf = 0;
    let pa = 0;
    const last = rows.slice(0, 5).map((r) => ({
      matchId: r.match_id,
      at: r.confirmed_at.toISOString(),
      result: (r.won ? 'W' : 'L') as 'W' | 'L',
      score: games
        .filter((g) => g.match_id === r.match_id)
        .map((g) => (r.side_no === 1 ? `${g.side1_points}-${g.side2_points}` : `${g.side2_points}-${g.side1_points}`))
        .join(' '),
    }));
    const bySide = new Map(rows.map((r) => [r.match_id, r.side_no]));
    for (const g of games) {
      const s = bySide.get(g.match_id);
      pf += s === 1 ? g.side1_points : g.side2_points;
      pa += s === 1 ? g.side2_points : g.side1_points;
    }
    return {
      playerId: id,
      vsPlayerId: vsId,
      wins: rows.filter((r) => r.won).length,
      losses: rows.filter((r) => !r.won).length,
      pointsFor: pf,
      pointsAgainst: pa,
      last,
    };
  }

  // ---------- match setup: find people ----------
  private async card(viewerId: string, ps: any[], sportCode?: string) {
    const pub = await this.view.publicSet(ps.map((p) => p.id));
    const career = ps.length
      ? await this.playerCareerStatsModel.findAll({
          where: { player_id: { [Op.in]: ps.map((p) => p.id) }, ...(sportCode ? { sport_code: sportCode } : {}) },
        })
      : [];
    return ps.map((p) => {
      const l = this.view.label(p, viewerId, pub);
      const c = career.find((x) => x.player_id === p.id);
      return {
        playerId: p.id,
        displayName: l.displayName,
        initials: l.initials,
        cityName: (p.cities ?? p.users?.cities)?.name ?? null,
        rating: c && c.rated_matches > 0 ? Math.round(c.rating) : null,
        avatarUrl: null,
        userId:
          p.is_self && ageOn(dateStr(p.dob), this.clock.now()) >= 18 && p.users?.age_status === 'ADULT'
            ? p.owner_user_id
            : null,
      };
    });
  }

  /** name (adults only), exact 10 digit phone (adults' self profile) or player id (QR; works for a child shown by the parent) */
  async search(user: AuthUser, q0: Record<string, any>) {
    const q = parse(searchQ, { q: q0.q, sportCode: q0.sportCode || undefined });
    const include = [
      { model: City, as: 'cities' },
      { model: User, as: 'users', include: [{ model: City, as: 'cities' }] },
    ];
    const adultBefore = new Date(this.clock.now().getTime() - 18 * 365.25 * 86_400_000);
    let ps: any[];
    if (UUID.test(q.q)) ps = await this.playerModel.findAll({ where: { id: q.q, deleted_at: null }, include });
    else if (/^[6-9][0-9]{9}$/.test(q.q))
      ps = await this.playerModel.findAll({
        where: {
          is_self: true,
          deleted_at: null,
          dob: { [Op.lte]: adultBefore },
          '$users.phone_e164$': `+91${q.q}`,
          '$users.deleted_at$': null,
          '$users.is_suspended$': false,
        },
        include,
      });
    else {
      const words = q.q.split(/\s+/).filter(Boolean).slice(0, 3);
      ps = await this.playerModel.findAll({
        where: {
          deleted_at: null,
          dob: { [Op.lte]: adultBefore },
          owner_user_id: { [Op.ne]: user.id },
          '$users.is_suspended$': false,
          '$users.deleted_at$': null,
          ...(q.sportCode
            ? {
                id: {
                  [Op.in]: literal(
                    `(SELECT ps.player_id FROM player_sports ps WHERE ps.sport_code = ${this.sequelize.escape(q.sportCode)})`,
                  ),
                },
              }
            : {}),
          [Op.and]: words.map((w) => ({
            [Op.or]: [{ first_name: { [Op.iLike]: `%${w}%` } }, { last_name: { [Op.iLike]: `%${w}%` } }],
          })),
        },
        include,
        order: [
          ['first_name', 'ASC'],
          ['id', 'ASC'],
        ],
        limit: 20,
      });
    }
    return this.card(
      user.id,
      ps.filter((p) => p.owner_user_id !== user.id),
      q.sportCode,
    );
  }

  async recent(user: AuthUser, q0: Record<string, any>) {
    const sportCode = q0.sportCode ? String(q0.sportCode) : undefined;
    const mineRows = await this.matchSidePlayerModel.findAll({
      attributes: ['match_id'],
      where: {
        '$players.owner_user_id$': user.id,
        '$matches.status$': { [Op.in]: ['LIVE', 'SUBMITTED', 'CONFIRMED'] },
        ...(sportCode ? { '$matches.sport_code$': sportCode } : {}),
      },
      include: [
        { model: Player, as: 'players', attributes: [] },
        { model: Match, as: 'matches', attributes: [] },
      ],
      order: [[{ model: Match, as: 'matches' }, 'created_at', 'DESC']],
      limit: 30,
    });
    const others = await this.matchSidePlayerModel.findAll({
      where: {
        match_id: { [Op.in]: mineRows.map((r) => r.match_id) },
        player_id: { [Op.ne]: null },
        '$players.owner_user_id$': { [Op.ne]: user.id },
        '$players.deleted_at$': null,
      },
      include: [
        {
          model: Player,
          as: 'players',
          include: [
            { model: City, as: 'cities' },
            { model: User, as: 'users', include: [{ model: City, as: 'cities' }] },
          ],
        },
        { model: Match, as: 'matches' },
      ],
      order: [[{ model: Match, as: 'matches' }, 'created_at', 'DESC']],
    });
    const seen = new Set<string>();
    const ps: any[] = [];
    for (const o of others) {
      if (!seen.has(o.player_id!)) {
        seen.add(o.player_id!);
        ps.push(o.players);
      }
      if (ps.length >= 10) break;
    }
    return this.card(user.id, ps, sportCode);
  }

  /** minimal card for picking a scorer by phone: first name and initial only, no phone echoed */
  async lookupUser(user: AuthUser, q: Record<string, any>) {
    const phone = parse(z.object({ phone: z.string().regex(/^[6-9][0-9]{9}$/) }), { phone: q.phone }).phone;
    const u = await this.userModel.findOne({
      where: { phone_e164: `+91${phone}`, deleted_at: null, is_suspended: false },
    });
    if (!u || u.id === user.id) throw new AppError('NOT_FOUND', 'No user with that number', 404);
    const parts = (u.name ?? '').split(/\s+/).filter(Boolean);
    const initials =
      parts
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('') || '?';
    return {
      userId: u.id,
      displayName: parts.length ? `${parts[0]}${parts[1] ? ` ${parts[1][0]}.` : ''}` : 'WhistleUp user',
      initials,
    };
  }
}
