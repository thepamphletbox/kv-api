import { Hooks } from '../../common/hooks';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppConfig } from '../../common/app-config.service';
import { STORAGE, Storage } from '../../provider/storage/storage';
import { AuthUser } from '../../common/auth';
import { ageOn, Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { resolveCity } from '../reference/geo';
import { cityDto, maskPhone } from './presenters';
import { MatchViewService } from '../matches/match-view.service';
import { removePlayerSport, PlayersService } from '../players/players.service';
import {
  Academy,
  AuditLog,
  City,
  Coach,
  Device,
  Match,
  Notification,
  ParentLink,
  Player,
  PlayerCareerStats,
  PlayerSport,
  RefreshToken,
  Sport,
  Upload,
  User,
  UserRole,
  UserSport,
} from '../../models';

const roleEnum = z.enum(['STUDENT', 'PARENT', 'COACH', 'ACADEMY_ADMIN', 'PLATFORM_ADMIN']);
export const playerCreateSchema = z.object({
  firstName: z.string().trim().min(1).max(40),
  lastName: z.string().trim().min(1).max(40),
  dob: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED']),
  cityId: z.string().uuid().optional(),
  sports: z
    .array(
      z.object({
        sportCode: z.string().min(1),
        level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE']).optional(),
        attributes: z.record(z.string(), z.string()).optional(),
      }),
    )
    .optional(),
});
const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    email: z.string().email().max(200).optional(),
    language: z.enum(['en', 'hi']).optional(),
    cityId: z.string().uuid().optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    avatarKey: z.string().max(300).optional(),
    whatsappOptIn: z.boolean().optional(),
    lastActiveRole: roleEnum.optional(),
  })
  .strict()
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat and lng must be sent together',
    path: ['lat'],
  });
const rolesSchema = z.object({
  role: roleEnum,
  selfPlayer: playerCreateSchema.optional(),
  playerOnly: z.boolean().optional(),
});
const sportsSchema = z.object({ sportCodes: z.array(z.string().min(1)).min(1).max(30) });
const deviceSchema = z.object({
  platform: z.enum(['android', 'ios', 'web']),
  pushToken: z.string().min(1).max(500),
  appVersion: z.string().max(40).optional(),
});

@Injectable()
export class MeService {
  constructor(
    @InjectModel(Academy) private readonly academyModel: typeof Academy,
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    @InjectModel(City) private readonly cityModel: typeof City,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(Device) private readonly deviceModel: typeof Device,
    @InjectModel(Match) private readonly matchModel: typeof Match,
    @InjectModel(Notification) private readonly notificationModel: typeof Notification,
    @InjectModel(ParentLink) private readonly parentLinkModel: typeof ParentLink,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(PlayerCareerStats) private readonly playerCareerStatsModel: typeof PlayerCareerStats,
    @InjectModel(PlayerSport) private readonly playerSportModel: typeof PlayerSport,
    @InjectModel(RefreshToken) private readonly refreshTokenModel: typeof RefreshToken,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(Upload) private readonly uploadModel: typeof Upload,
    @InjectModel(User) private readonly userModel: typeof User,
    @InjectModel(UserRole) private readonly userRoleModel: typeof UserRole,
    @InjectModel(UserSport) private readonly userSportModel: typeof UserSport,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly cfg: AppConfig,
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly players: PlayersService,
    private readonly matchView: MatchViewService,
  ) {}

  async get(userId: string) {
    const u = await this.userModel.findOne({
      where: { id: userId },
      include: [
        { model: UserRole, as: 'user_roles', separate: true },
        { model: City, as: 'cities' },
      ],
      rejectOnEmpty: true,
    });
    const [sports, playerDtos, coach, academy, unread] = await Promise.all([
      this.userSportModel.findAll({ where: { user_id: userId }, order: [['sport_code', 'ASC']] }),
      this.players.listOwned(userId),
      this.coachModel.findOne({ attributes: ['id'], where: { user_id: userId } }),
      this.academyModel.findOne({ attributes: ['id'], where: { admin_user_id: userId } }),
      this.notificationModel.count({ where: { user_id: userId, read_at: null } }),
    ]);
    const selfIds = playerDtos.map((p: any) => p.id);
    const career = selfIds.length
      ? await this.playerCareerStatsModel.findAll({
          where: { player_id: { [Op.in]: selfIds }, matches: { [Op.gt]: 0 } },
          order: [['sport_code', 'ASC']],
        })
      : [];
    const bySport = new Map<string, { sportCode: string; rating?: number; matches: number }>();
    for (const c of career) {
      const cur = bySport.get(c.sport_code) ?? { sportCode: c.sport_code, matches: 0 };
      cur.matches += c.matches;
      if (c.rated_matches > 0 && (cur.rating === undefined || c.rating > cur.rating)) cur.rating = Math.round(c.rating);
      bySport.set(c.sport_code, cur);
    }
    const playedSports = [...bySport.values()];
    const tasks = await this.matchModel.findAll({
      where: {
        status: { [Op.in]: ['SCHEDULED', 'LIVE'] },
        [Op.or]: [{ scorer_user_id: userId }, { pending_scorer_user_id: userId }],
      },
      order: [
        ['scheduled_at', 'ASC NULLS LAST'],
        ['created_at', 'ASC'],
      ],
    });
    tasks.sort((a, b) => Number(b.status === 'LIVE') - Number(a.status === 'LIVE'));
    const next = tasks[0]
      ? await this.matchView.dto(
          await this.matchView.load(tasks[0].id),
          userId,
          u.user_roles.map((r) => r.role),
        )
      : null;
    return {
      id: u.id,
      phoneMasked: maskPhone(u.phone_e164),
      ...(u.name ? { name: u.name } : {}),
      ...(u.email ? { email: u.email } : {}),
      language: u.language,
      ...(u.cities ? { city: cityDto(u.cities) } : {}),
      ...(u.lat !== null && u.lng !== null ? { lat: Number(u.lat), lng: Number(u.lng) } : {}),
      ...(u.avatar_key ? { avatarUrl: await this.storage.presignGet(u.avatar_key) } : {}),
      roles: u.user_roles.map((r) => r.role),
      ...(u.last_active_role ? { lastActiveRole: u.last_active_role } : {}),
      kycStatus: u.kyc_status,
      ageStatus: u.age_status,
      parentLinked:
        u.age_status === 'TEEN_ACTIVE' &&
        (await this.parentLinkModel.count({ where: { teen_user_id: u.id, status: 'ACTIVE' } })) > 0,
      whatsappOptIn: u.whatsapp_opt_in,
      sportCodes: sports.map((s) => s.sport_code),
      players: playerDtos,
      coachId: coach?.id ?? null,
      academyId: academy?.id ?? null,
      unreadNotifications: unread,
      personas: {
        student: playerDtos.some((p: any) => (p.enrolledSports ?? []).length > 0),
        player: u.player_only || playedSports.length > 0,
      },
      playedSports,
      scorerTasks: { count: tasks.length, next },
      unreadMessages: 0, // chat arrives with the chat module
    };
  }

  async patch(user: AuthUser, body: unknown) {
    const b = parse(patchSchema, body);
    if (b.lastActiveRole && !user.roles.includes(b.lastActiveRole)) {
      throw new AppError('VALIDATION_FAILED', 'lastActiveRole must be one of your roles', 422, [
        { field: 'lastActiveRole', message: 'not one of your roles' },
      ]);
    }
    if (b.cityId && !(await this.cityModel.findOne({ where: { id: b.cityId, is_active: true } }))) {
      throw new AppError('VALIDATION_FAILED', 'Unknown city', 422, [{ field: 'cityId', message: 'unknown city' }]);
    }
    if (b.avatarKey && !(await this.uploadModel.findOne({ where: { key: b.avatarKey, owner_user_id: user.id } }))) {
      throw new AppError('VALIDATION_FAILED', 'avatarKey must come from POST /uploads', 422, [
        { field: 'avatarKey', message: 'unknown upload key' },
      ]);
    }
    // Coarse location (2 decimals, about 1 km). Without an explicit cityId, a position near a supported city sets it.
    const lat = b.lat === undefined ? undefined : Math.round(b.lat * 100) / 100;
    const lng = b.lng === undefined ? undefined : Math.round(b.lng * 100) / 100;
    let cityId = b.cityId;
    if (!cityId && lat !== undefined && lng !== undefined) {
      const r = await resolveCity(lat, lng);
      if (r.supported) cityId = r.cityId!;
    }
    await this.userModel.update(
      {
        lat,
        lng,
        name: b.name,
        email: b.email,
        language: b.language,
        city_id: cityId,
        avatar_key: b.avatarKey,
        whatsapp_opt_in: b.whatsappOptIn,
        last_active_role: b.lastActiveRole,
        updated_at: this.clock.now(),
      },
      { where: { id: user.id } },
    );
    return this.get(user.id);
  }

  async requestDeletion(userId: string) {
    const now = this.clock.now();
    await this.sequelize.transaction(async (tx) => {
      await this.userModel.update({ deleted_at: now, updated_at: now }, { where: { id: userId }, transaction: tx });
      await this.refreshTokenModel.update(
        { revoked_at: now },
        { where: { user_id: userId, revoked_at: null }, transaction: tx },
      );
      await this.auditLogModel.create(
        { actor_user_id: userId, action: 'ACCOUNT_DELETION_REQUESTED', entity_type: 'user', entity_id: userId },
        { transaction: tx },
      );
    });
    await Hooks.emit('account.deletion_requested', userId); // DPDP effects (BE-41)
  }

  async addRole(user: AuthUser, body: unknown) {
    const b = parse(rolesSchema, body);
    if (b.role === 'PLATFORM_ADMIN') throw new AppError('FORBIDDEN', 'PLATFORM_ADMIN cannot be self-assigned', 403);
    const now = this.clock.now();
    const me = await this.userModel.findOne({ where: { id: user.id }, rejectOnEmpty: true });
    if (me.age_status !== 'ADULT' && b.role !== 'STUDENT')
      throw new AppError('TEEN_RESTRICTED', 'Coach and academy accounts are for adults', 403);
    if (b.role === 'STUDENT') {
      const existing = await this.playerModel.findOne({
        where: { owner_user_id: user.id, is_self: true, deleted_at: null },
      });
      if (!existing) {
        if (!b.selfPlayer)
          throw new AppError('VALIDATION_FAILED', 'selfPlayer is required for STUDENT', 422, [
            { field: 'selfPlayer', message: 'required' },
          ]);
        const sp = b.selfPlayer;
        // U18 (D-203): 13-17 sign up through POST /me/age-check + parent approval; under 13 stays parent-managed
        const age = ageOn(sp.dob, now);
        if (age < 13) throw new AppError('AGE_UNDER_18', 'Ask a parent to sign up and add you', 422);
        if (age < 18)
          throw new AppError('AGE_CHECK_REQUIRED', 'Use POST /me/age-check, then ask a parent to approve', 422);
        await this.validateSports(sp.sports?.map((s) => s.sportCode) ?? []);
        if (sp.cityId) await this.assertCity(sp.cityId);
        const id = newId();
        await this.sequelize.transaction(async (tx) => {
          await this.playerModel.create(
            {
              id,
              owner_user_id: user.id,
              is_self: true,
              first_name: sp.firstName,
              last_name: sp.lastName,
              dob: new Date(`${sp.dob}T00:00:00Z`),
              gender: sp.gender,
              city_id: sp.cityId ?? me.city_id,
            },
            { transaction: tx },
          );
          for (const s of sp.sports ?? [])
            await this.playerSportModel.create(
              { player_id: id, sport_code: s.sportCode, level: s.level, attributes: s.attributes ?? {} },
              { transaction: tx },
            );
        });
        if (!me.name)
          await this.userModel.update({ name: `${sp.firstName} ${sp.lastName}` }, { where: { id: user.id } });
      }
    }
    if (b.playerOnly && b.role === 'STUDENT')
      await this.userModel.update({ player_only: true }, { where: { id: user.id } });
    await this.userRoleModel.bulkCreate([{ user_id: user.id, role: b.role }], { ignoreDuplicates: true });
    if (b.role === 'COACH') {
      const name = me.name ?? (b.selfPlayer ? `${b.selfPlayer.firstName} ${b.selfPlayer.lastName}` : 'New coach');
      await this.coachModel.bulkCreate([{ id: newId(), user_id: user.id, display_name: name }], {
        ignoreDuplicates: true,
      });
    }
    if (!me.last_active_role) {
      await this.userModel.update({ last_active_role: b.role as any }, { where: { id: user.id } });
    }
    return this.get(user.id);
  }

  async setSports(userId: string, body: unknown) {
    const { sportCodes } = parse(sportsSchema, body);
    const codes = [...new Set(sportCodes)];
    await this.validateSports(codes);
    // additive (never removes a sport that has players or history); also adds the sports to the caller's own player
    const self = await this.playerModel.findOne({
      attributes: ['id'],
      where: { owner_user_id: userId, is_self: true, deleted_at: null },
    });
    await this.sequelize.transaction(async (tx) => {
      await this.userSportModel.bulkCreate(
        codes.map((c) => ({ user_id: userId, sport_code: c })),
        { ignoreDuplicates: true, transaction: tx },
      );
      if (self)
        await this.playerSportModel.bulkCreate(
          codes.map((c) => ({ player_id: self.id, sport_code: c })),
          { ignoreDuplicates: true, transaction: tx },
        );
    });
  }

  /** D-82: removes the sport from the caller's own player and sport list; history is kept */
  async removeSport(userId: string, sportCode: string) {
    const self = await this.playerModel.findOne({
      attributes: ['id'],
      where: { owner_user_id: userId, is_self: true, deleted_at: null },
    });
    if (self) await removePlayerSport(self.id, sportCode, this.clock.now());
    await this.userSportModel.destroy({ where: { user_id: userId, sport_code: sportCode } });
  }

  async registerDevice(userId: string, body: unknown) {
    const b = parse(deviceSchema, body);
    await this.deviceModel.bulkCreate(
      [
        {
          id: newId(),
          user_id: userId,
          platform: b.platform,
          push_token: b.pushToken,
          app_version: b.appVersion,
          updated_at: this.clock.now(),
        },
      ],
      {
        // A version that wasn't sent keeps its stored value
        updateOnDuplicate: ['platform', 'updated_at', ...(b.appVersion === undefined ? [] : ['app_version' as const])],
        conflictAttributes: ['user_id', 'push_token'],
      },
    );
  }

  private async validateSports(codes: string[]) {
    if (!codes.length) return;
    const found = await this.sportModel.findAll({
      attributes: ['code'],
      where: { code: { [Op.in]: codes }, enabled: true },
    });
    const ok = new Set(found.map((f) => f.code));
    const bad = codes.filter((c) => !ok.has(c));
    if (bad.length) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Unknown or disabled sport',
        422,
        bad.map((c) => ({ field: 'sportCodes', message: `unknown sport ${c}` })),
      );
    }
  }
  private async assertCity(id: string) {
    if (!(await this.cityModel.findOne({ where: { id } }))) {
      throw new AppError('VALIDATION_FAILED', 'Unknown city', 422, [{ field: 'cityId', message: 'unknown city' }]);
    }
  }
}
