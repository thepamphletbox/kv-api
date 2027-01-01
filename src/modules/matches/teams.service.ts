import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Includeable } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { MAX_BENCH, MAX_TEAM, POSITIONS, positionError } from '../../domain/volleyball';
import { dateStr } from '../me/presenters';
import { MatchViewService } from './match-view.service';
import { Player, Sport, Team, TeamMember, User } from '../../models';

const member = z
  .object({
    playerId: z.string().uuid().optional(),
    guestName: z.string().trim().min(1).max(60).optional(),
    role: z.enum(['STARTER', 'BENCH', 'LIBERO']).default('STARTER'),
    jerseyNo: z.number().int().min(0).max(99).optional(),
    position: z.enum(POSITIONS).nullable().optional(),
  })
  .refine((m) => !!m.playerId !== !!m.guestName, { message: 'give playerId or guestName' });
const createSchema = z.object({
  name: z.string().trim().min(2).max(40),
  sportCode: z.string().max(40).default('VOLLEYBALL'),
  members: z
    .array(member)
    .max(MAX_TEAM + MAX_BENCH + 1)
    .default([]),
});
const patchSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  members: z
    .array(member)
    .max(MAX_TEAM + MAX_BENCH + 1)
    .optional(),
});

/** reusable rosters (V2b / VB-BE-06). Roster shape is checked when a team is used in a match; here only the caps. */
@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(Team) private readonly teamModel: typeof Team,
    @InjectModel(TeamMember) private readonly teamMemberModel: typeof TeamMember,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly view: MatchViewService,
  ) {}

  private async checkMembers(user: AuthUser, ms: z.infer<typeof member>[]) {
    const n = (r: string) => ms.filter((m) => m.role === r).length;
    if (n('BENCH') > MAX_BENCH)
      throw new AppError('VALIDATION_FAILED', `At most ${MAX_BENCH} on the bench`, 422, [
        { field: 'members', message: 'too many bench players' },
      ]);
    if (n('LIBERO') > 1)
      throw new AppError('VALIDATION_FAILED', 'At most 1 libero', 422, [
        { field: 'members', message: 'too many liberos' },
      ]);
    if (n('STARTER') > MAX_TEAM)
      throw new AppError('VALIDATION_FAILED', `At most ${MAX_TEAM} starters`, 422, [
        { field: 'members', message: 'too many starters' },
      ]);
    for (const m of ms) {
      const e = positionError(m.role, m.position);
      if (e) throw new AppError('VALIDATION_FAILED', e, 422, [{ field: 'members.position', message: e }]);
    }
    const ids = ms.map((m) => m.playerId).filter(Boolean) as string[];
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'A player appears twice', 400, [
        { field: 'members', message: 'duplicate player' },
      ]);
    const ps = await this.playerModel.findAll({ where: { id: { [Op.in]: ids }, deleted_at: null } });
    if (ps.length !== ids.length) throw new AppError('NOT_FOUND', 'Player not found', 404);
    for (const p of ps)
      if (p.owner_user_id !== user.id && ageOn(dateStr(p.dob), this.clock.now()) < 18)
        throw new AppError('VALIDATION_FAILED', "Another family's minor cannot be added to a team", 422, [
          { field: 'members', message: 'minor not yours' },
        ]);
  }
  private rows(teamId: string, ms: z.infer<typeof member>[], from = 0) {
    return ms.map((m, i) => ({
      id: newId(),
      team_id: teamId,
      player_id: m.playerId ?? null,
      is_guest: !!m.guestName,
      guest_name: m.guestName ?? null,
      role: m.role,
      jersey_no: m.jerseyNo ?? null,
      playing_position: m.position ?? (m.role === 'LIBERO' ? 'LIBERO' : null),
      sort_order: from + i + 1,
    }));
  }

  async dto(t: any, viewerId: string) {
    const ms = t.team_members ?? [];
    const pids = ms.map((m: any) => m.player_id).filter(Boolean) as string[];
    const pub = await this.view.publicSet(pids);
    return {
      id: t.id,
      name: t.name,
      sportCode: t.sport_code,
      ownerUserId: t.owner_user_id,
      isMine: t.owner_user_id === viewerId,
      createdAt: t.created_at.toISOString(),
      counts: {
        starters: ms.filter((m: any) => m.role === 'STARTER').length,
        bench: ms.filter((m: any) => m.role === 'BENCH').length,
        libero: ms.filter((m: any) => m.role === 'LIBERO').length,
      },
      members: ms.map((m: any) => {
        const l = m.is_guest
          ? {
              displayName: m.guest_name,
              initials: m.guest_name
                .split(/\s+/)
                .map((w: string) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase(),
            }
          : this.view.label(m.players, viewerId, pub);
        return {
          id: m.id,
          playerId: m.player_id,
          isGuest: m.is_guest,
          displayName: l.displayName,
          initials: l.initials,
          role: m.role,
          jerseyNo: m.jersey_no,
          position: m.playing_position ?? null,
          order: m.sort_order,
          isMine: m.players?.owner_user_id === viewerId,
        };
      }),
    };
  }
  private readonly include: Includeable[] = [
    {
      model: TeamMember,
      as: 'team_members',
      separate: true,
      include: [{ model: Player, as: 'players' }],
      order: [['sort_order', 'ASC']],
    },
  ];
  async load(id: string) {
    const t = await this.teamModel.findOne({ where: { id, deleted_at: null }, include: this.include });
    if (!t) throw new AppError('NOT_FOUND', 'Team not found', 404);
    return t;
  }

  async create(user: AuthUser, raw: unknown) {
    return this.make(user, parse(createSchema, raw));
  }
  /** also used by a friendly that saves its ad-hoc side as a team */
  async make(user: AuthUser, b: { name: string; sportCode: string; members: z.infer<typeof member>[] }) {
    if (!(await this.sportModel.findOne({ where: { code: b.sportCode, scoring_enabled: true } })))
      throw new AppError('VALIDATION_FAILED', 'Teams are not available for this sport', 422, [
        { field: 'sportCode', message: 'unsupported sport' },
      ]);
    await this.checkMembers(user, b.members);
    const me = await this.userModel.findOne({ where: { id: user.id }, rejectOnEmpty: true });
    const id = newId();
    await this.sequelize.transaction(async (tx) => {
      await this.teamModel.create(
        { id, name: b.name, sport_code: b.sportCode, owner_user_id: user.id, city_id: me.city_id },
        { transaction: tx },
      );
      await this.teamMemberModel.bulkCreate(this.rows(id, b.members), { transaction: tx });
    });
    return this.dto(await this.load(id), user.id);
  }

  /** mine=true: the caller's teams; otherwise teams of the sport, searchable by name (to pick an opponent) */
  async list(user: AuthUser, q: Record<string, any>) {
    const mine = q.mine === 'true';
    const rows = await this.teamModel.findAll({
      where: {
        deleted_at: null,
        ...(q.sportCode ? { sport_code: String(q.sportCode) } : {}),
        ...(mine ? { owner_user_id: user.id } : {}),
        ...(q.q ? { name: { [Op.iLike]: `%${String(q.q)}%` } } : {}),
      },
      include: this.include,
      order: [
        ['name', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: 50,
    });
    return { items: await Promise.all(rows.map((t) => this.dto(t, user.id))) };
  }
  async get(user: AuthUser, id: string) {
    return this.dto(await this.load(id), user.id);
  }

  private async mine(user: AuthUser, id: string) {
    const t = await this.load(id);
    if (t.owner_user_id !== user.id && !user.roles.includes('PLATFORM_ADMIN'))
      throw new AppError('FORBIDDEN', 'Only the team manager can change it', 403);
    return t;
  }
  async patch(user: AuthUser, id: string, raw: unknown) {
    const b = parse(patchSchema, raw);
    await this.mine(user, id);
    if (b.members) await this.checkMembers(user, b.members);
    await this.sequelize.transaction(async (tx) => {
      await this.teamModel.update(
        { ...(b.name ? { name: b.name } : {}), updated_at: this.clock.now() },
        { where: { id }, transaction: tx },
      );
      if (b.members) {
        await this.teamMemberModel.destroy({ where: { team_id: id }, transaction: tx });
        await this.teamMemberModel.bulkCreate(this.rows(id, b.members), { transaction: tx });
      }
    });
    return this.dto(await this.load(id), user.id);
  }
  async remove(user: AuthUser, id: string) {
    await this.mine(user, id);
    await this.teamModel.update({ deleted_at: this.clock.now() }, { where: { id } });
  }
  async addMember(user: AuthUser, id: string, raw: unknown) {
    const m = parse(member, raw);
    const t = await this.mine(user, id);
    const all = [
      ...t.team_members.map((x: any) => ({
        playerId: x.player_id ?? undefined,
        guestName: x.guest_name ?? undefined,
        role: x.role,
        position: x.playing_position,
      })),
      m,
    ] as any[];
    if (m.playerId && t.team_members.some((x: any) => x.player_id === m.playerId))
      throw new AppError('CONFLICT', 'Already in the team', 409);
    await this.checkMembers(user, all);
    await this.teamMemberModel.bulkCreate(
      this.rows(id, [m], Math.max(0, ...t.team_members.map((x: any) => x.sort_order))),
    );
    return this.dto(await this.load(id), user.id);
  }
  async removeMember(user: AuthUser, id: string, memberId: string) {
    await this.mine(user, id);
    await this.teamMemberModel.destroy({ where: { id: memberId, team_id: id } });
    return this.dto(await this.load(id), user.id);
  }
}
