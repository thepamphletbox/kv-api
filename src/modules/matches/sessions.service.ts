import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { RALLY_RULESETS } from '../../domain/match-rules';
import { NotificationsService } from '../notifications/notifications.service';
import { MATCH_INCLUDE, MatchViewService } from './match-view.service';
import { MatchesService } from './matches.service';
import {
  Competition,
  Follow,
  Match,
  MatchSidePlayer,
  PlaySession,
  Player,
  SessionMember,
  Sport,
  Team,
  TeamMember,
  User,
} from '../../models';

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  sportCode: z.string().min(2).max(40),
  venue: z.string().trim().max(80).optional(),
  startsAt: z.string().datetime().optional(),
  visibility: z.enum(['PRIVATE', 'PUBLIC']).default('PRIVATE'),
});
const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  venue: z.string().trim().max(80).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  visibility: z.enum(['PRIVATE', 'PUBLIC']).optional(),
});
const inviteSchema = z.object({ userId: z.string().uuid(), role: z.enum(['MEMBER', 'SCORER']).default('MEMBER') });
const nameOf = (n: string | null | undefined) => {
  const p = (n ?? '').split(/\s+/).filter(Boolean);
  return p.length ? `${p[0]}${p[1] ? ` ${p[1][0]}.` : ''}` : 'WhistleUp user';
};

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Competition) private readonly competitionModel: typeof Competition,
    @InjectModel(Follow) private readonly followModel: typeof Follow,
    @InjectModel(Match) private readonly matchModel: typeof Match,
    @InjectModel(MatchSidePlayer) private readonly matchSidePlayerModel: typeof MatchSidePlayer,
    @InjectModel(PlaySession) private readonly playSessionModel: typeof PlaySession,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(SessionMember) private readonly sessionMemberModel: typeof SessionMember,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(TeamMember) private readonly teamMemberModel: typeof TeamMember,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly view: MatchViewService,
    private readonly matches: MatchesService,
    private readonly notifications: NotificationsService,
  ) {}

  private notify(userId: string, event: string, title: string, body: string, link: string, key: string) {
    return this.notifications
      .notify({ userId, event, title, body, deepLink: link, dedupeKey: `${event}:${key}` })
      .catch(() => undefined);
  }

  /** who may see a session: creator, anyone invited or a member, followers, or anyone if PUBLIC */
  async canSee(s: any, userId: string) {
    if (s.visibility === 'PUBLIC' || s.creator_id === userId) return true;
    if (await this.sessionMemberModel.count({ where: { session_id: s.id, user_id: userId } })) return true;
    return !!(await this.followModel.count({ where: { user_id: userId, target_type: 'SESSION', target_id: s.id } }));
  }
  private async load(id: string, user: AuthUser, creatorOnly = false) {
    const s = await this.playSessionModel.findOne({ where: { id } });
    if (!s || !(await this.canSee(s, user.id))) throw new AppError('NOT_FOUND', 'Session not found', 404);
    if (creatorOnly && s.creator_id !== user.id)
      throw new AppError('FORBIDDEN', 'Only the session creator can do this', 403);
    return s;
  }

  async dto(s: any, user: AuthUser) {
    const [members, followers, creator, ms, mine] = await Promise.all([
      this.sessionMemberModel.findAll({
        where: { session_id: s.id },
        include: [{ model: User, as: 'users' }],
        order: [['created_at', 'ASC']],
      }),
      this.followModel.findAll({
        where: { target_type: 'SESSION', target_id: s.id },
        include: [{ model: User, as: 'users' }],
        order: [['created_at', 'ASC']],
      }),
      this.userModel.findOne({ where: { id: s.creator_id } }),
      this.matchModel.findAll({
        where: { session_id: s.id },
        include: MATCH_INCLUDE,
        order: [
          ['queue_pos', 'ASC'],
          ['created_at', 'ASC'],
        ],
      }),
      this.sessionMemberModel.findOne({ where: { session_id: s.id, user_id: user.id } }),
    ]);
    const isCreator = s.creator_id === user.id;
    const matches = [];
    for (const m of ms) matches.push(await this.view.dto(m, user.id, user.roles));
    return {
      id: s.id,
      creatorId: s.creator_id,
      creatorName: nameOf(creator?.name),
      name: s.name,
      sportCode: s.sport_code,
      venue: s.venue,
      startsAt: s.starts_at?.toISOString() ?? null,
      status: s.status,
      visibility: s.visibility,
      members: members.map((m) => ({
        userId: m.user_id,
        displayName: nameOf(m.users.name),
        role: m.role,
        status: m.status,
      })),
      matches,
      followers: isCreator ? followers.map((f) => ({ userId: f.user_id, displayName: nameOf(f.users.name) })) : [],
      followerCount: followers.length,
      isFollowing: followers.some((f) => f.user_id === user.id),
      me: { isCreator, memberStatus: mine?.status ?? null, memberRole: mine?.role ?? null },
    };
  }

  async create(user: AuthUser, raw: unknown) {
    const b = parse(createSchema, raw);
    const sport = await this.sportModel.findOne({ where: { code: b.sportCode } });
    if (!sport) throw new AppError('NOT_FOUND', 'Sport not found', 404);
    if (!sport.scoring_enabled || (b.sportCode !== 'VOLLEYBALL' && !RALLY_RULESETS[b.sportCode]))
      throw new AppError('VALIDATION_FAILED', 'Match scoring is not available for this sport yet', 422, [
        { field: 'sportCode', message: 'unsupported sport' },
      ]);
    const s = await this.playSessionModel.create({
      id: newId(),
      creator_id: user.id,
      name: b.name,
      sport_code: b.sportCode,
      venue: b.venue ?? null,
      starts_at: b.startsAt ? new Date(b.startsAt) : null,
      visibility: b.visibility,
    });
    return this.dto(s, user);
  }
  async mine(user: AuthUser) {
    const joined = await this.sessionMemberModel.findAll({
      attributes: ['session_id'],
      where: { user_id: user.id, status: { [Op.ne]: 'DECLINED' } },
    });
    const ss = await this.playSessionModel.findAll({
      where: { [Op.or]: [{ creator_id: user.id }, { id: { [Op.in]: joined.map((m) => m.session_id) } }] },
      order: [
        ['starts_at', 'DESC'],
        ['created_at', 'DESC'],
      ],
      limit: 50,
    });
    return Promise.all(ss.map((s) => this.dto(s, user)));
  }
  async get(user: AuthUser, id: string) {
    return this.dto(await this.load(id, user), user);
  }
  async patch(user: AuthUser, id: string, raw: unknown) {
    const b = parse(patchSchema, raw);
    const s = await this.load(id, user, true);
    await s.update({
      ...(b.name ? { name: b.name } : {}),
      ...(b.venue !== undefined ? { venue: b.venue } : {}),
      ...(b.startsAt !== undefined ? { starts_at: b.startsAt ? new Date(b.startsAt) : null } : {}),
      ...(b.visibility ? { visibility: b.visibility } : {}),
    });
    return this.dto(s, user);
  }
  async close(user: AuthUser, id: string) {
    const s = await this.load(id, user, true);
    return this.dto(await s.update({ status: 'CLOSED' }), user);
  }

  /** creator only: CLOSED to OPEN, members and history kept */
  async reopen(user: AuthUser, id: string) {
    const s = await this.load(id, user, true);
    if (s.status !== 'CLOSED') throw new AppError('CONFLICT', 'The session is already open', 409);
    return this.dto(await s.update({ status: 'OPEN' }), user);
  }
  /** "Start again with same group": a new OPEN session with the same people, re-invited (declined members are left out) */
  async clone(user: AuthUser, id: string, raw: unknown) {
    const b = parse(
      z.object({
        name: z.string().trim().min(2).max(80).optional(),
        startsAt: z.string().datetime().nullable().optional(),
      }),
      raw ?? {},
    );
    const s = await this.load(id, user, true);
    const ms = await this.sessionMemberModel.findAll({
      where: { session_id: id, status: { [Op.ne]: 'DECLINED' }, user_id: { [Op.ne]: user.id } },
    });
    const nid = newId();
    await this.sequelize.transaction(async (tx) => {
      await this.playSessionModel.create(
        {
          id: nid,
          creator_id: user.id,
          name: b.name ?? s.name,
          sport_code: s.sport_code,
          venue: s.venue,
          starts_at: b.startsAt ? new Date(b.startsAt) : null,
          visibility: s.visibility,
        },
        { transaction: tx },
      );
      await this.sessionMemberModel.bulkCreate(
        ms.map((m) => ({
          session_id: nid,
          user_id: m.user_id,
          role: m.role === 'SCORER' ? 'MEMBER' : m.role,
          status: 'INVITED',
        })),
        { transaction: tx },
      );
    });
    for (const m of ms)
      await this.notify(
        m.user_id,
        'SESSION_INVITE',
        'Play session invite',
        `You were invited to ${b.name ?? s.name}.`,
        `whistleup://sessions/${nid}`,
        `${nid}:${m.user_id}`,
      );
    return this.dto(await this.playSessionModel.findOne({ where: { id: nid }, rejectOnEmpty: true }), user);
  }

  // ---------- members ----------
  async invite(user: AuthUser, id: string, raw: unknown) {
    const b = parse(inviteSchema, raw);
    const s = await this.load(id, user, true);
    if (s.status !== 'OPEN') throw new AppError('CONFLICT', 'The session is closed', 409);
    if (b.userId === user.id)
      throw new AppError('VALIDATION_FAILED', 'You are the creator', 400, [{ field: 'userId', message: 'creator' }]);
    const target = await this.userModel.findOne({ where: { id: b.userId, deleted_at: null, is_suspended: false } });
    if (!target) throw new AppError('NOT_FOUND', 'User not found', 404);
    if (
      b.role === 'SCORER' &&
      !(await this.followModel.count({ where: { user_id: b.userId, target_type: 'SESSION', target_id: id } }))
    )
      throw new AppError('CONFLICT', 'Only a follower of this session can be promoted to scorer', 409);
    const ex = await this.sessionMemberModel.findOne({ where: { session_id: id, user_id: b.userId } });
    if (ex && ex.status !== 'DECLINED')
      throw new AppError('CONFLICT', `Already ${ex.status === 'ACCEPTED' ? 'a member' : 'invited'}`, 409);
    await this.sessionMemberModel.upsert({ session_id: id, user_id: b.userId, role: b.role, status: 'INVITED' });
    await this.notify(
      b.userId,
      'SESSION_INVITE',
      b.role === 'SCORER' ? 'Scorer invite' : 'Play session invite',
      b.role === 'SCORER' ? `You were asked to score in ${s.name}.` : `You were invited to ${s.name}.`,
      `whistleup://sessions/${id}`,
      `${id}:${b.userId}:${Date.now()}`,
    );
    return this.dto(s, user);
  }
  async respond(user: AuthUser, id: string, userId: string, raw: unknown) {
    const b = parse(z.object({ accept: z.boolean() }), raw);
    const m = await this.sessionMemberModel.findOne({ where: { session_id: id, user_id: userId } });
    if (!m || userId !== user.id) throw new AppError('NOT_FOUND', 'No invite for you', 404);
    if (m.status !== 'INVITED') throw new AppError('CONFLICT', `The invite was already ${m.status}`, 409);
    await this.sessionMemberModel.update(
      { status: b.accept ? 'ACCEPTED' : 'DECLINED' },
      { where: { session_id: id, user_id: userId } },
    );
    return this.dto(await this.playSessionModel.findOne({ where: { id }, rejectOnEmpty: true }), user);
  }
  async remove(user: AuthUser, id: string, userId: string) {
    const s = await this.load(id, user);
    if (s.creator_id !== user.id && userId !== user.id)
      throw new AppError('FORBIDDEN', 'Only the creator can remove other members', 403);
    await this.sessionMemberModel.destroy({ where: { session_id: id, user_id: userId } });
    return this.dto(s, user);
  }

  // ---------- match queue ----------
  /** accepted members (MEMBER or SCORER) who are not playing in the match */
  async eligibleScorers(sessionId: string) {
    const ms = await this.sessionMemberModel.findAll({ where: { session_id: sessionId, status: 'ACCEPTED' } });
    return ms.map((m) => m.user_id);
  }
  async queue(user: AuthUser, id: string, raw: any) {
    const s = await this.load(id, user, true);
    if (s.status !== 'OPEN') throw new AppError('CONFLICT', 'The session is closed', 409);
    if (raw?.sportCode && raw.sportCode !== s.sport_code)
      throw new AppError('VALIDATION_FAILED', 'Match sport differs from the session sport', 400, [
        { field: 'sportCode', message: 'must equal the session sport' },
      ]);
    if (raw?.scorerMode === 'USER' && !(await this.eligibleScorers(id)).includes(raw.scorerUserId))
      throw new AppError('VALIDATION_FAILED', 'The scorer must be an accepted member of the session', 422, [
        { field: 'scorerUserId', message: 'not a session member' },
      ]);
    for (const sd of Array.isArray(raw?.sides) ? raw.sides : []) {
      // saved-team sides: every account holder in the team must belong to the session
      if (!sd?.teamId) continue;
      const ms = await this.teamMemberModel.findAll({
        where: { team_id: sd.teamId, '$teams.deleted_at$': null },
        include: [
          { model: Player, as: 'players' },
          { model: Team, as: 'teams', attributes: [] },
        ],
      });
      for (const m of ms) {
        const owner = m.players?.owner_user_id;
        if (!owner || owner === user.id) continue;
        const mem = await this.sessionMemberModel.findOne({ where: { session_id: id, user_id: owner } });
        if (!mem || mem.status === 'DECLINED')
          throw new AppError(
            'VALIDATION_FAILED',
            'Every player of a team must be a member of the session (invited or accepted): add them first',
            422,
            [{ field: 'sides', message: 'team member not in session' }],
          );
      }
    }
    raw = { ...raw, players: await this.sessionPlayers(user, s, raw?.players) };
    const m = await this.matches.create(user, { ...raw, sportCode: s.sport_code });
    const pos = ((await this.matchModel.max<number | null, any>('queue_pos', { where: { session_id: id } })) ?? 0) + 1;
    await this.matchModel.update({ session_id: id, queue_pos: pos }, { where: { id: m.id } });
    return this.view.dto(await this.view.load(m.id), user.id, user.roles);
  }
  /**
   * Session match rules: every player must belong to the session (invited or accepted). `{userId}` adds someone new in one call:
   * they are invited to the session and take a slot in the match; accepting the match accepts the session.
   */
  private async sessionPlayers(user: AuthUser, s: any, players: any) {
    if (!Array.isArray(players)) return players;
    const out: any[] = [];
    for (const p of players) {
      if (p?.userId) {
        const self = await this.playerModel.findOne({
          where: { owner_user_id: p.userId, is_self: true, deleted_at: null },
          include: [{ model: User, as: 'users' }],
        });
        if (!self || self.users.deleted_at || self.users.is_suspended)
          throw new AppError('NOT_FOUND', 'Player not found', 404);
        if (self.owner_user_id !== user.id) {
          const ex = await this.sessionMemberModel.findOne({ where: { session_id: s.id, user_id: p.userId } });
          if (!ex || ex.status === 'DECLINED') await this.invite(user, s.id, { userId: p.userId });
        }
        out.push({ sideNo: p.sideNo, ...(p.role ? { role: p.role } : {}), playerId: self.id });
        continue;
      }
      if (s.sport_code === 'VOLLEYBALL' && p?.guestName && !p.playerId) {
        out.push(p);
        continue;
      } // guests (name only) are allowed in volleyball friendlies
      if (!p?.playerId)
        throw new AppError(
          'VALIDATION_FAILED',
          'Players in a session match must be session members: use userId to add someone new',
          422,
          [{ field: 'players', message: 'use playerId of a member or userId' }],
        );
      const pl = await this.playerModel.findOne({ where: { id: p.playerId, deleted_at: null } });
      if (pl && pl.owner_user_id !== user.id) {
        const mem = await this.sessionMemberModel.findOne({ where: { session_id: s.id, user_id: pl.owner_user_id } });
        if (!mem || mem.status === 'DECLINED')
          throw new AppError(
            'VALIDATION_FAILED',
            'Every player must be a member of the session (invited or accepted): add them with userId',
            422,
            [{ field: 'players', message: 'not a session member' }],
          );
      }
      out.push(p);
    }
    return out;
  }
  async reorder(user: AuthUser, id: string, raw: unknown) {
    const b = parse(z.object({ matchIds: z.array(z.string().uuid()).min(1).max(100) }), raw);
    const s = await this.load(id, user, true);
    const open = await this.matchModel.findAll({
      attributes: ['id'],
      where: { session_id: id, status: { [Op.in]: ['SCHEDULED', 'LIVE'] } },
    });
    const ids = new Set(open.map((m) => m.id));
    if (
      new Set(b.matchIds).size !== b.matchIds.length ||
      b.matchIds.some((x) => !ids.has(x)) ||
      b.matchIds.length !== ids.size
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'matchIds must list every unfinished match of the session exactly once',
        400,
        [{ field: 'matchIds', message: 'must be the full unfinished queue' }],
      );
    const done = await this.matchModel.count({
      where: { session_id: id, status: { [Op.notIn]: ['SCHEDULED', 'LIVE'] } },
    });
    await this.sequelize.transaction(async (tx) => {
      for (const [i, mid] of b.matchIds.entries())
        await this.matchModel.update({ queue_pos: done + i + 1 }, { where: { id: mid }, transaction: tx });
    });
    return this.dto(s, user);
  }

  // ---------- follows ----------
  private async follow(user: AuthUser, type: 'SESSION' | 'TOURNAMENT', id: string) {
    let name: string;
    if (type === 'SESSION') {
      const s = await this.playSessionModel.findOne({ where: { id } });
      if (!s || s.creator_id === user.id || !(await this.canSee(s, user.id)))
        throw new AppError(
          s?.creator_id === user.id ? 'CONFLICT' : 'NOT_FOUND',
          s?.creator_id === user.id ? 'You created this session' : 'Session not found',
          s?.creator_id === user.id ? 409 : 404,
        );
      name = s.name;
    } else {
      const c = await this.competitionModel.findOne({ where: { id } });
      if (!c || (c.status === 'DRAFT' && c.organiser_user_id !== user.id))
        throw new AppError('NOT_FOUND', 'Tournament not found', 404);
      name = c.name;
    }
    const f = await this.addFollow(user.id, type, id);
    return { id: f.id, targetType: type, targetId: id, name, createdAt: f.created_at.toISOString() };
  }
  /** follow a player (their account): adults with a self player; a teen only by accepted teammates / session members (D-204). Managed children stay private. */
  async followUser(user: AuthUser, id: string) {
    const t = await this.userModel.findOne({
      where: { id, deleted_at: null, is_suspended: false },
      include: [{ model: Player, as: 'players', separate: true, where: { is_self: true, deleted_at: null } }],
    });
    const self = t?.players[0];
    const teen = t?.age_status === 'TEEN_ACTIVE';
    if (!t || !self) throw new AppError('NOT_FOUND', 'Player not found', 404);
    if (
      teen
        ? !(await this.isTeammateOf(user.id, t.id))
        : ageOn(self.dob.toISOString().slice(0, 10), this.clock.now()) < 18
    )
      throw new AppError('NOT_FOUND', 'Player not found', 404);
    if (t.id === user.id) throw new AppError('CONFLICT', 'You cannot follow yourself', 409);
    const f = await this.addFollow(user.id, 'USER', id);
    return {
      id: f.id,
      targetType: 'USER',
      targetId: id,
      name: `${self.first_name} ${self.last_name.charAt(0)}.`,
      createdAt: f.created_at.toISOString(),
    };
  }
  /** following twice returns the first follow */
  private async addFollow(userId: string, type: string, targetId: string) {
    const key = { user_id: userId, target_type: type, target_id: targetId };
    await this.followModel.bulkCreate([{ id: newId(), ...key }], { ignoreDuplicates: true });
    return this.followModel.findOne({ where: key, rejectOnEmpty: true });
  }
  /** the viewer shares an accepted match slot or an accepted session membership with the teen */
  private async isTeammateOf(viewerId: string, teenUserId: string) {
    const mine = (
      await this.playerModel.findAll({ attributes: ['id'], where: { owner_user_id: viewerId, deleted_at: null } })
    ).map((p) => p.id);
    const theirs = (
      await this.playerModel.findAll({
        attributes: ['id'],
        where: { owner_user_id: teenUserId, is_self: true, deleted_at: null },
      })
    ).map((p) => p.id);
    if (mine.length && theirs.length) {
      const t = await this.matchSidePlayerModel.findAll({
        attributes: ['match_id'],
        where: { player_id: { [Op.in]: theirs }, status: 'ACCEPTED' },
      });
      if (
        t.length &&
        (await this.matchSidePlayerModel.count({
          where: { match_id: { [Op.in]: t.map((x) => x.match_id) }, player_id: { [Op.in]: mine }, status: 'ACCEPTED' },
        })) > 0
      )
        return true;
    }
    const ts = await this.sessionMemberModel.findAll({
      attributes: ['session_id'],
      where: { user_id: teenUserId, status: 'ACCEPTED' },
    });
    if (!ts.length) return false;
    const ids = ts.map((x) => x.session_id);
    return (
      (await this.sessionMemberModel.count({
        where: { user_id: viewerId, status: 'ACCEPTED', session_id: { [Op.in]: ids } },
      })) +
        (await this.playSessionModel.count({ where: { id: { [Op.in]: ids }, creator_id: viewerId } })) >
      0
    );
  }
  followSession(u: AuthUser, id: string) {
    return this.follow(u, 'SESSION', id);
  }
  followCompetition(u: AuthUser, id: string) {
    return this.follow(u, 'TOURNAMENT', id);
  }
  async unfollow(user: AuthUser, type: 'SESSION' | 'TOURNAMENT' | 'USER', id: string) {
    await this.followModel.destroy({ where: { user_id: user.id, target_type: type, target_id: id } });
  }
  async follows(user: AuthUser) {
    const fs = await this.followModel.findAll({ where: { user_id: user.id }, order: [['created_at', 'DESC']] });
    const ss = await this.playSessionModel.findAll({
      where: { id: { [Op.in]: fs.filter((f) => f.target_type === 'SESSION').map((f) => f.target_id) } },
    });
    const cs = await this.competitionModel.findAll({
      where: { id: { [Op.in]: fs.filter((f) => f.target_type === 'TOURNAMENT').map((f) => f.target_id) } },
    });
    const us = await this.playerModel.findAll({
      where: {
        owner_user_id: { [Op.in]: fs.filter((f) => f.target_type === 'USER').map((f) => f.target_id) },
        is_self: true,
      },
    });
    const nameOfF = (f: any) =>
      f.target_type === 'USER'
        ? (() => {
            const p = us.find((x) => x.owner_user_id === f.target_id);
            return p ? `${p.first_name} ${p.last_name.charAt(0)}.` : '';
          })()
        : ((f.target_type === 'SESSION' ? ss : cs).find((x: any) => x.id === f.target_id)?.name ?? '');
    return fs.map((f) => ({
      id: f.id,
      targetType: f.target_type,
      targetId: f.target_id,
      name: nameOfF(f),
      createdAt: f.created_at.toISOString(),
    }));
  }
}
