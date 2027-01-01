import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppConfig } from '../../common/app-config.service';
import { STORAGE, Storage } from '../../provider/storage/storage';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { resolveCity } from './geo';
import { cityDto } from '../me/presenters';
import { City, Sport, SportCityOverride, SportRequest, SportSkill, Upload } from '../../models';

const sportRequestSchema = z
  .object({
    sportCode: z.string().min(1).optional(),
    sportName: z.string().trim().min(2).max(80).optional(),
    cityId: z.string().uuid().optional(),
  })
  .refine((v) => v.sportCode || v.sportName, { message: 'sportCode or sportName is required', path: ['sportName'] });

const MAX_BYTES = 10 * 1024 * 1024;
const uploadSchema = z.object({
  purpose: z.enum(['AVATAR', 'CREDENTIAL', 'VENUE_PHOTO', 'CHAT_IMAGE', 'PLAYER_AVATAR']),
  contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
  sizeBytes: z.number().int().min(1).max(MAX_BYTES),
});
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
const UPLOAD_TTL_SEC = 600;

@Injectable()
export class ReferenceService {
  constructor(
    @InjectModel(City) private readonly cityModel: typeof City,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(SportCityOverride) private readonly sportCityOverrideModel: typeof SportCityOverride,
    @InjectModel(SportRequest) private readonly sportRequestModel: typeof SportRequest,
    @InjectModel(Upload) private readonly uploadModel: typeof Upload,
    private readonly sequelize: Sequelize,
    private readonly cfg: AppConfig,
    private readonly clock: Clock,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  /** Onboarding: nearest active city to a position and whether it is inside the supported radius. */
  async resolveGeo(lat: unknown, lng: unknown) {
    const q = parse(z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }), {
      lat,
      lng,
    });
    return resolveCity(q.lat, q.lng);
  }

  async cities() {
    const rows = await this.cityModel.findAll({ where: { is_active: true }, order: [['name', 'ASC']] });
    return rows.map((c) => cityDto(c));
  }

  /** Sports catalogue; with cityId adds coach counts and BR-01 availability. */
  async sports(cityId?: string) {
    if (cityId && !z.string().uuid().safeParse(cityId).success) {
      throw new AppError('VALIDATION_FAILED', 'cityId must be a uuid', 400, [
        { field: 'cityId', message: 'invalid uuid' },
      ]);
    }
    const rows = await this.sportModel.findAll({
      where: { enabled: true },
      include: [
        {
          model: SportSkill,
          as: 'sport_skills',
          separate: true,
          where: { active: true },
          order: [['sort_order', 'ASC']],
        },
      ],
      order: [['sort_order', 'ASC']],
    });
    let counts = new Map<string, number>();
    let forced = new Set<string>();
    let min = 15;
    if (cityId) {
      min = await this.cfg.get('SPORT_CITY_MIN_COACHES', 15);
      const grouped = await this.sequelize.query<{ sport_code: string; n: bigint }>(
        `
        SELECT cs.sport_code, COUNT(*)::bigint AS n
        FROM coach_sports cs JOIN coaches c ON c.id = cs.coach_id JOIN users u ON u.id = c.user_id
        WHERE cs.status = 'VERIFIED' AND u.city_id = $1::uuid AND u.deleted_at IS NULL AND NOT u.is_suspended
        GROUP BY cs.sport_code`,
        { bind: [cityId], type: QueryTypes.SELECT },
      );
      counts = new Map(grouped.map((g) => [g.sport_code, Number(g.n)]));
      const ov = await this.sportCityOverrideModel.findAll({ where: { city_id: cityId, force_enabled: true } });
      forced = new Set(ov.map((o) => o.sport_code));
    }
    return rows.map((s) => ({
      code: s.code,
      name: s.name,
      nameHi: s.name_hi,
      abbr: s.abbr,
      color: s.color,
      sortOrder: s.sort_order,
      enabled: s.enabled,
      scoringEnabled: s.scoring_enabled,
      venueTypes: s.venue_types,
      skills: s.sport_skills.map((k) => ({
        code: k.code,
        label: k.label,
        sortOrder: k.sort_order,
        optional: k.optional,
      })),
      attributes: s.attributes,
      ...(cityId
        ? {
            cityCoachCount: counts.get(s.code) ?? 0,
            availableInCity: (counts.get(s.code) ?? 0) >= min || forced.has(s.code),
          }
        : {}),
    }));
  }

  /** BR-01: set of sport codes visible in a city (>= threshold verified coaches, or force-enabled). */
  async availableSportCodes(cityId: string): Promise<Set<string>> {
    const rows = await this.sports(cityId);
    return new Set(rows.filter((r: any) => r.availableInCity).map((r: any) => r.code));
  }

  async createSportRequest(userId: string, body: unknown) {
    const b = parse(sportRequestSchema, body);
    if (b.sportCode && !(await this.sportModel.findOne({ where: { code: b.sportCode } }))) {
      throw new AppError('VALIDATION_FAILED', 'Unknown sport', 422, [{ field: 'sportCode', message: 'unknown sport' }]);
    }
    if (b.cityId && !(await this.cityModel.findOne({ where: { id: b.cityId } }))) {
      throw new AppError('VALIDATION_FAILED', 'Unknown city', 422, [{ field: 'cityId', message: 'unknown city' }]);
    }
    const dup = await this.sportRequestModel.findOne({
      where: {
        user_id: userId,
        sport_code: b.sportCode ?? null,
        sport_name: b.sportName ?? null,
        city_id: b.cityId ?? null,
      },
    });
    if (dup) return { id: dup.id };
    const id = newId();
    await this.sportRequestModel.create({
      id,
      user_id: userId,
      sport_code: b.sportCode,
      sport_name: b.sportName,
      city_id: b.cityId,
    });
    return { id };
  }

  async presignUpload(userId: string, body: unknown) {
    const b = parse(uploadSchema, body);
    if (b.purpose !== 'CREDENTIAL' && b.contentType === 'application/pdf') {
      throw new AppError('VALIDATION_FAILED', 'PDF is only allowed for credentials', 422, [
        { field: 'contentType', message: 'PDF only for CREDENTIAL' },
      ]);
    }
    const key = `${b.purpose.toLowerCase()}/${userId}/${newId()}.${EXT[b.contentType]}`;
    const signed = await this.storage.presignPut(key, b.contentType, b.sizeBytes, UPLOAD_TTL_SEC);
    await this.uploadModel.create({
      key,
      owner_user_id: userId,
      purpose: b.purpose,
      content_type: b.contentType,
      size_bytes: b.sizeBytes,
    });
    return { key, uploadUrl: signed.uploadUrl, headers: signed.headers, expiresAt: signed.expiresAt.toISOString() };
  }
}
