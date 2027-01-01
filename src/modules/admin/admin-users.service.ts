import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op, fn, col } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { AuditLog, Coach, RefreshToken, SportRequest, User, UserRole } from '../../models';

const suspendSchema = z.object({ suspended: z.boolean(), reason: z.string().trim().min(3).max(500) });

@Injectable()
export class AdminUsersService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    @InjectModel(RefreshToken) private readonly refreshTokenModel: typeof RefreshToken,
    @InjectModel(SportRequest) private readonly sportRequestModel: typeof SportRequest,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
  ) {}

  /** A02 user search by name, phone or e-mail (min 2 chars), 50 rows max. */
  async search(q: unknown) {
    const term = parse(z.string().trim().min(2).max(60), q);
    const digits = term.replace(/\D/g, '');
    const rows = await this.userModel.findAll({
      where: {
        deleted_at: null,
        [Op.or]: [
          { name: { [Op.iLike]: `%${term}%` } },
          { email: { [Op.iLike]: `%${term}%` } },
          ...(digits.length >= 3 ? [{ phone_e164: { [Op.like]: `%${digits}%` } }] : []),
        ],
      },
      include: [
        { model: UserRole, as: 'user_roles', separate: true },
        { model: Coach, as: 'coaches', attributes: ['id'] },
      ],
      order: [
        ['created_at', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 50,
    });
    return rows.map((u) => ({
      id: u.id,
      name: u.name ?? '',
      phone: u.phone_e164,
      roles: u.user_roles.map((r) => r.role),
      coachId: u.coaches?.id ?? null,
      isSuspended: u.is_suspended,
      createdAt: u.created_at.toISOString(),
    }));
  }

  /** Suspending signs the user out everywhere; the AuthGuard already refuses suspended accounts. */
  async suspend(admin: AuthUser, id: string, raw: unknown) {
    const b = parse(suspendSchema, raw);
    const u = await this.userModel.findOne({ where: { id } });
    if (!u) throw new AppError('NOT_FOUND', 'User not found', 404);
    if (u.id === admin.id) throw new AppError('CONFLICT', 'You cannot suspend yourself', 409);
    const now = this.clock.now();
    await this.sequelize.transaction(async (tx) => {
      await this.userModel.update({ is_suspended: b.suspended, updated_at: now }, { where: { id }, transaction: tx });
      if (b.suspended)
        await this.refreshTokenModel.update(
          { revoked_at: now },
          { where: { user_id: id, revoked_at: null }, transaction: tx },
        );
      await this.auditLogModel.create(
        {
          actor_user_id: admin.id,
          action: b.suspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
          entity_type: 'user',
          entity_id: id,
          after: { reason: b.reason } as any,
          created_at: now,
        },
        { transaction: tx },
      );
    });
  }

  /** A05 demand: requests grouped by sport and city, biggest first. */
  async sportRequests() {
    const rows = (await this.sportRequestModel.findAll({
      attributes: ['sport_code', 'sport_name', 'city_id', [fn('COUNT', col('*')), 'n']],
      group: ['sport_code', 'sport_name', 'city_id'],
      raw: true,
    })) as unknown as { sport_code: string | null; sport_name: string | null; city_id: string | null; n: number }[];
    return rows
      .filter((r) => r.city_id && (r.sport_code || r.sport_name))
      .map((r) => ({ sport: (r.sport_code ?? r.sport_name)!, cityId: r.city_id!, count: r.n }))
      .sort((a, b) => b.count - a.count || a.sport.localeCompare(b.sport));
  }
}
