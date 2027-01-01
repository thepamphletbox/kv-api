import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { PAYMENT_GATEWAY, PaymentGateway } from '../../provider/payment/payment-gateway';
import { STORAGE, Storage } from '../../provider/storage/storage';
import { AppConfig } from '../../common/app-config.service';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import {
  Academy,
  AuditLog,
  Batch,
  Coach,
  CoachSport,
  Credential,
  Sport,
  Upload,
  User,
  UserRole,
  Venue,
  VenueSport,
} from '../../models';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  bio: z.string().trim().min(80).max(1000).optional(),
  languages: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  photoKey: z.string().max(300).optional(),
  gstin: z.string().regex(GSTIN, 'Invalid GSTIN').optional(),
});
const PLAYING_LEVELS = ['CLUB', 'DISTRICT', 'STATE', 'NATIONAL', 'PRO', 'INTERNATIONAL'] as const;
const coachSportSchema = z
  .object({
    yearsCoaching: z.number().int().min(0).max(60),
    playingLevel: z.enum(PLAYING_LEVELS).optional(),
    specialisations: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
    headline: z.string().trim().max(60).optional(),
    minAge: z.number().int().min(3).max(90).optional(),
    maxAge: z.number().int().min(3).max(99).optional(),
  })
  .refine((v) => v.minAge == null || v.maxAge == null || v.minAge <= v.maxAge, {
    message: 'minAge must be <= maxAge',
    path: ['maxAge'],
  });
const CREDENTIAL_TYPES = [
  'NIS',
  'SAI',
  'FEDERATION_LICENCE',
  'PLAYING_CERTIFICATE',
  'FIRST_AID',
  'POLICE_VERIFICATION',
  'OTHER',
] as const;
const credentialSchema = z.object({
  sportCode: z.string().min(1).optional(),
  type: z.enum(CREDENTIAL_TYPES),
  issuer: z.string().trim().max(120).optional(),
  year: z.number().int().min(1950).max(2100).optional(),
  fileKey: z.string().min(1).max(300),
});
const payoutSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('UPI'),
    upiId: z.string().regex(/^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}$/, 'Invalid UPI id'),
  }),
  z.object({
    method: z.literal('BANK'),
    accountNumber: z.string().regex(/^[0-9]{9,18}$/, 'Account number must be 9-18 digits'),
    ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC'),
    accountName: z.string().trim().min(2).max(80),
  }),
]);

@Injectable()
export class CoachService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    @InjectModel(Batch) private readonly batchModel: typeof Batch,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(Credential) private readonly credentialModel: typeof Credential,
    @InjectModel(Sport) private readonly sportModel: typeof Sport,
    @InjectModel(Upload) private readonly uploadModel: typeof Upload,
    @InjectModel(User) private readonly userModel: typeof User,
    @InjectModel(UserRole) private readonly userRoleModel: typeof UserRole,
    @InjectModel(Venue) private readonly venueModel: typeof Venue,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly cfg: AppConfig,
    @Inject(STORAGE) private readonly storage: Storage,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /** The coach row of the calling user (COACH role required by guard). */
  async coachOf(userId: string) {
    const c = await this.coachModel.findOne({ where: { user_id: userId } });
    if (!c) throw new AppError('FORBIDDEN', 'No coach profile', 403);
    return c;
  }

  /** Venue must be usable by this coach (own, or shared by their academy) and offer the sport. Throws 422 otherwise. */
  async assertVenueForSport(coach: { id: string; academy_id: string | null }, venueId: string, sportCode: string) {
    const v = await this.venueModel.findOne({
      where: {
        id: venueId,
        [Op.or]: [{ owner_coach_id: coach.id }, ...(coach.academy_id ? [{ academy_id: coach.academy_id }] : [])],
      },
      include: [{ model: VenueSport, as: 'venue_sports', separate: true }],
    });
    if (!v)
      throw new AppError('VALIDATION_FAILED', 'Unknown venue', 422, [
        { field: 'venueId', message: 'not one of your venues' },
      ]);
    if (!v.venue_sports.some((x) => x.sport_code === sportCode)) {
      throw new AppError('VALIDATION_FAILED', 'Venue does not offer this sport', 422, [
        { field: 'venueId', message: `venue does not offer ${sportCode}` },
      ]);
    }
    return v;
  }

  async createProfile(user: AuthUser, body: unknown) {
    const b = parse(profileSchema, body);
    const u = await this.userModel.findOne({ where: { id: user.id }, rejectOnEmpty: true });
    const existing = await this.coachModel.findOne({ where: { user_id: user.id } });
    const displayName = b.displayName ?? existing?.display_name ?? u.name;
    if (!displayName)
      throw new AppError('VALIDATION_FAILED', 'displayName is required', 400, [
        { field: 'displayName', message: 'required' },
      ]);
    if (b.photoKey) await this.assertUpload(user.id, b.photoKey, ['AVATAR']);
    const data = {
      display_name: displayName,
      bio: b.bio,
      languages: b.languages,
      photo_key: b.photoKey,
      gstin: b.gstin,
      updated_at: this.clock.now(),
    };
    const coach = existing
      ? await existing.update(data)
      : await this.coachModel.create({ id: newId(), user_id: user.id, ...data, languages: b.languages ?? [] });
    await this.userRoleModel.bulkCreate([{ user_id: user.id, role: 'COACH' }], { ignoreDuplicates: true });
    if (!u.last_active_role) await this.userModel.update({ last_active_role: 'COACH' }, { where: { id: user.id } });
    return this.self(coach.id);
  }

  async updateProfile(user: AuthUser, body: unknown) {
    const b = parse(profileSchema, body);
    const coach = await this.coachOf(user.id);
    if (b.photoKey) await this.assertUpload(user.id, b.photoKey, ['AVATAR']);
    await this.coachModel.update(
      {
        display_name: b.displayName,
        bio: b.bio,
        languages: b.languages,
        photo_key: b.photoKey,
        gstin: b.gstin,
        updated_at: this.clock.now(),
      },
      { where: { id: coach.id } },
    );
    return this.self(coach.id);
  }

  async getProfile(user: AuthUser) {
    return this.self((await this.coachOf(user.id)).id);
  }

  async putSport(user: AuthUser, sportCode: string, body: unknown) {
    const b = parse(coachSportSchema, body);
    const coach = await this.coachOf(user.id);
    const sport = await this.sportModel.findOne({ where: { code: sportCode, enabled: true } });
    if (!sport) throw new AppError('NOT_FOUND', 'Unknown sport', 404);
    const current = await this.coachSportModel.findAll({ where: { coach_id: coach.id } });
    const existing = current.find((s) => s.sport_code === sportCode);
    const max = await this.cfg.get<number>('MAX_SPORTS_PER_COACH', 5);
    if (!existing && current.length >= max)
      throw new AppError('MAX_SPORTS_REACHED', `A coach can teach at most ${max} sports`, 422);
    const data = {
      years_coaching: b.yearsCoaching,
      playing_level: b.playingLevel ?? null,
      specialisations: b.specialisations ?? [],
      headline: b.headline ?? null,
      min_age: b.minAge ?? null,
      max_age: b.maxAge ?? null,
    };
    await this.coachSportModel.upsert({ coach_id: coach.id, sport_code: sportCode, ...data });
    return this.sportDto(coach.id, sportCode);
  }

  async deleteSport(user: AuthUser, sportCode: string) {
    const coach = await this.coachOf(user.id);
    const cs = await this.coachSportModel.findOne({ where: { coach_id: coach.id, sport_code: sportCode } });
    if (!cs) throw new AppError('NOT_FOUND', 'Sport not found on your profile', 404);
    const active = await this.batchModel.count({
      where: { coach_id: coach.id, sport_code: sportCode, status: { [Op.in]: ['ACTIVE', 'PAUSED'] } },
    });
    if (active) throw new AppError('ACTIVE_BATCHES_EXIST', 'Close your active batches for this sport first', 409);
    await this.coachSportModel.destroy({ where: { coach_id: coach.id, sport_code: sportCode } });
  }

  /** PRD §6.1: DRAFT|REJECTED -> SUBMITTED, needs BR-10 profile, a credential for the sport, KYC PASSED, payout account. */
  async submit(user: AuthUser, sportCode: string) {
    const coach = await this.coachOf(user.id);
    const cs = await this.coachSportModel.findOne({ where: { coach_id: coach.id, sport_code: sportCode } });
    if (!cs) throw new AppError('NOT_FOUND', 'Add this sport to your profile first', 404);
    if (cs.status !== 'DRAFT' && cs.status !== 'REJECTED')
      throw new AppError('CONFLICT', `Cannot submit a ${cs.status} sport`, 409);
    const missing = await this.missingForSubmission(coach.id, user.id, sportCode);
    if (missing.length) {
      const code = missing.includes('KYC') ? 'KYC_REQUIRED' : 'VALIDATION_FAILED';
      throw new AppError(
        code,
        'Complete these before submitting',
        422,
        missing.map((m) => ({ field: m, message: 'required for submission' })),
      );
    }
    const now = this.clock.now();
    await this.sequelize.transaction(async (tx) => {
      await this.coachSportModel.update(
        { status: 'SUBMITTED', rejection_reason: null },
        { where: { coach_id: coach.id, sport_code: sportCode }, transaction: tx },
      );
      await this.auditLogModel.create(
        {
          actor_user_id: user.id,
          action: 'COACH_SPORT_SUBMITTED',
          entity_type: 'coach_sport',
          entity_id: `${coach.id}:${sportCode}`,
          before: { status: cs.status },
          after: { status: 'SUBMITTED' },
          created_at: now,
        },
        { transaction: tx },
      );
    });
    return this.sportDto(coach.id, sportCode);
  }

  async addCredential(user: AuthUser, body: unknown) {
    const b = parse(credentialSchema, body);
    const coach = await this.coachOf(user.id);
    await this.assertUpload(user.id, b.fileKey, ['CREDENTIAL']);
    if (
      b.sportCode &&
      !(await this.coachSportModel.findOne({ where: { coach_id: coach.id, sport_code: b.sportCode } }))
    ) {
      throw new AppError('VALIDATION_FAILED', 'Add the sport to your profile before attaching credentials', 422, [
        { field: 'sportCode', message: 'not one of your sports' },
      ]);
    }
    const row = await this.credentialModel.create({
      id: newId(),
      coach_id: coach.id,
      sport_code: b.sportCode ?? null,
      type: b.type,
      issuer: b.issuer,
      year: b.year,
      file_key: b.fileKey,
    });
    return this.credentialDto(row);
  }

  async deleteCredential(user: AuthUser, id: string) {
    const coach = await this.coachOf(user.id);
    const row = await this.credentialModel.findOne({ where: { id, coach_id: coach.id } });
    if (!row) throw new AppError('NOT_FOUND', 'Credential not found', 404);
    if (row.verified) throw new AppError('CONFLICT', 'A verified credential cannot be deleted', 409);
    await this.credentialModel.destroy({ where: { id } });
  }

  async putPayoutAccount(user: AuthUser, body: unknown) {
    const target = parse(payoutSchema, body);
    const coach = await this.coachOf(user.id);
    const acct = await this.gateway.createFundAccount(coach.id, target, coach.display_name);
    await this.coachModel.update(
      {
        payout_method: target.method,
        payout_masked: acct.masked,
        payout_ref: acct.ref,
        payout_verified: acct.verified,
        updated_at: this.clock.now(),
      },
      { where: { id: coach.id } },
    );
    return { masked: acct.masked, verified: acct.verified };
  }

  // ---------- builders ----------

  async venueCount(coach: { id: string; academy_id: string | null }) {
    return this.venueModel.count({
      where: {
        [Op.or]: [{ owner_coach_id: coach.id }, ...(coach.academy_id ? [{ academy_id: coach.academy_id }] : [])],
      },
    });
  }

  /** BR-10 checks, in display order. Codes double as `missingForSubmission` entries. */
  private async profileGaps(coach: any, sports: any[], venues: number): Promise<string[]> {
    const gaps: string[] = [];
    if (!coach.photo_key) gaps.push('PHOTO');
    if (!coach.display_name?.trim()) gaps.push('NAME');
    if ((coach.bio ?? '').length < 80) gaps.push('BIO');
    if (!coach.languages?.length) gaps.push('LANGUAGE');
    if (!sports.some((s) => s.years_coaching != null && s.playing_level)) gaps.push('PLAYING_LEVEL');
    if (!sports.some((s) => s.min_age != null && s.max_age != null)) gaps.push('AGE_GROUP');
    if (venues < 1) gaps.push('VENUE');
    return gaps;
  }

  async missingForSubmission(coachId: string, userId: string, sportCode: string): Promise<string[]> {
    const coach = await this.coachModel.findOne({ where: { id: coachId }, rejectOnEmpty: true });
    const [sports, venues, creds, user] = await Promise.all([
      this.coachSportModel.findAll({ where: { coach_id: coachId } }),
      this.venueCount(coach),
      this.credentialModel.count({ where: { coach_id: coachId, sport_code: sportCode } }),
      this.userModel.findOne({ where: { id: userId }, rejectOnEmpty: true }),
    ]);
    const missing = await this.profileGaps(coach, sports, venues);
    if (!creds) missing.push('CREDENTIAL');
    if (user.kyc_status !== 'PASSED') missing.push('KYC');
    if (!coach.payout_method || !coach.payout_ref) missing.push('PAYOUT');
    return missing;
  }

  async sportDto(coachId: string, sportCode: string) {
    const cs = await this.coachSportModel.findOne({
      where: { coach_id: coachId, sport_code: sportCode },
      include: [{ model: Coach, as: 'coaches' }],
      rejectOnEmpty: true,
    });
    const missing =
      cs.status === 'DRAFT' || cs.status === 'REJECTED'
        ? await this.missingForSubmission(coachId, cs.coaches.user_id, sportCode)
        : [];
    return this.mapSport(cs, missing);
  }

  private mapSport(cs: any, missing: string[]) {
    return {
      sportCode: cs.sport_code,
      yearsCoaching: cs.years_coaching,
      ...(cs.playing_level ? { playingLevel: cs.playing_level } : {}),
      specialisations: cs.specialisations,
      ...(cs.headline ? { headline: cs.headline } : {}),
      status: cs.status,
      rejectionReason: cs.rejection_reason ?? null,
      missingForSubmission: missing,
    };
  }

  credentialDto(c: any) {
    return {
      id: c.id,
      ...(c.sport_code ? { sportCode: c.sport_code } : {}),
      type: c.type,
      ...(c.issuer ? { issuer: c.issuer } : {}),
      ...(c.year ? { year: c.year } : {}),
      fileKey: c.file_key,
      verified: c.verified,
    };
  }

  /** CoachSelf (also used by the admin verification queue). */
  async self(coachId: string) {
    const coach = await this.coachModel.findOne({
      where: { id: coachId },
      include: [
        { model: CoachSport, as: 'coach_sports', separate: true, order: [['created_at', 'ASC']] },
        { model: Credential, as: 'credentials', separate: true, order: [['created_at', 'ASC']] },
        { model: Academy, as: 'academies' },
        { model: User, as: 'users' },
      ],
      rejectOnEmpty: true,
    });
    const venues = await this.venueCount(coach);
    const gaps = await this.profileGaps(coach, coach.coach_sports, venues);
    const checks = 7;
    const sports = await Promise.all(
      coach.coach_sports.map(async (cs) => {
        const m =
          cs.status === 'DRAFT' || cs.status === 'REJECTED'
            ? await this.missingForSubmission(coachId, coach.user_id, cs.sport_code)
            : [];
        return this.mapSport(cs, m);
      }),
    );
    return {
      id: coach.id,
      displayName: coach.display_name,
      ...(coach.bio ? { bio: coach.bio } : {}),
      languages: coach.languages,
      photoUrl: coach.photo_key ? await this.storage.presignGet(coach.photo_key) : null,
      policeVerified: coach.police_verified,
      kycStatus: coach.users.kyc_status,
      ...(coach.payout_method
        ? { payout: { method: coach.payout_method, masked: coach.payout_masked, verified: coach.payout_verified } }
        : {}),
      completenessPct: Math.round(((checks - gaps.length) / checks) * 100),
      sports,
      credentials: coach.credentials.map((c) => this.credentialDto(c)),
      academy: coach.academies ? { id: coach.academies.id, name: coach.academies.name } : null,
    };
  }

  private async assertUpload(userId: string, key: string, purposes: string[]) {
    const up = await this.uploadModel.findOne({ where: { key, owner_user_id: userId } });
    if (!up || !purposes.includes(up.purpose)) {
      throw new AppError('VALIDATION_FAILED', 'File key must come from POST /uploads for this purpose', 422, [
        { field: 'fileKey', message: `unknown upload (expected ${purposes.join('|')})` },
      ]);
    }
  }
}
