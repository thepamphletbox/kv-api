import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { PAYMENT_GATEWAY, PaymentGateway } from '../../provider/payment/payment-gateway';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { Hooks } from '../../common/hooks';
import {
  Assessment,
  AssessmentScore,
  Attendance,
  AuditLog,
  Batch,
  Booking,
  ChatMessage,
  City,
  Coach,
  CoachSport,
  Consent,
  Device,
  Enrolment,
  Invoice,
  Notification,
  NotificationPref,
  ParentLink,
  Payment,
  Player,
  PlayerBadge,
  PlayerRating,
  PlayerSport,
  RefreshToken,
  Refund,
  Report,
  Review,
  Session,
  Upload,
  User,
  UserRole,
} from '../../models';

const DAY = 86_400_000;
export const PURGE_AFTER_DAYS = 30;

/** DPDP: data export, effects of a deletion request / consent withdrawal (BR-40), and the purge job that anonymises after 30 days. */
@Injectable()
export class DpdpService implements OnModuleInit {
  constructor(
    @InjectModel(Assessment) private readonly assessmentModel: typeof Assessment,
    @InjectModel(AssessmentScore) private readonly assessmentScoreModel: typeof AssessmentScore,
    @InjectModel(Attendance) private readonly attendanceModel: typeof Attendance,
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    @InjectModel(Booking) private readonly bookingModel: typeof Booking,
    @InjectModel(ChatMessage) private readonly chatMessageModel: typeof ChatMessage,
    @InjectModel(Coach) private readonly coachModel: typeof Coach,
    @InjectModel(CoachSport) private readonly coachSportModel: typeof CoachSport,
    @InjectModel(Consent) private readonly consentModel: typeof Consent,
    @InjectModel(Device) private readonly deviceModel: typeof Device,
    @InjectModel(Enrolment) private readonly enrolmentModel: typeof Enrolment,
    @InjectModel(Notification) private readonly notificationModel: typeof Notification,
    @InjectModel(NotificationPref) private readonly notificationPrefModel: typeof NotificationPref,
    @InjectModel(ParentLink) private readonly parentLinkModel: typeof ParentLink,
    @InjectModel(Payment) private readonly paymentModel: typeof Payment,
    @InjectModel(Player) private readonly playerModel: typeof Player,
    @InjectModel(PlayerBadge) private readonly playerBadgeModel: typeof PlayerBadge,
    @InjectModel(PlayerRating) private readonly playerRatingModel: typeof PlayerRating,
    @InjectModel(PlayerSport) private readonly playerSportModel: typeof PlayerSport,
    @InjectModel(RefreshToken) private readonly refreshTokenModel: typeof RefreshToken,
    @InjectModel(Report) private readonly reportModel: typeof Report,
    @InjectModel(Review) private readonly reviewModel: typeof Review,
    @InjectModel(Upload) private readonly uploadModel: typeof Upload,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  onModuleInit() {
    Hooks.on('account.deletion_requested', 'dpdp', (userId) => this.onDeletionRequested(userId));
    Hooks.on('consent.withdrawn', 'dpdp', (playerId) => this.onConsentWithdrawn(playerId));
  }

  // ---------- export (data principal right) ----------
  async exportData(user: AuthUser) {
    const id = user.id;
    const u = await this.userModel.findOne({
      where: { id },
      include: [
        { model: UserRole, as: 'user_roles', separate: true },
        { model: City, as: 'cities' },
      ],
      rejectOnEmpty: true,
    });
    const players = await this.playerModel.findAll({
      where: { owner_user_id: id },
      include: [{ model: PlayerSport, as: 'player_sports', separate: true }],
    });
    const pids = players.map((p) => p.id);
    const [
      consents,
      enrolments,
      bookings,
      payments,
      attendance,
      assessments,
      reviews,
      messages,
      notifications,
      prefs,
      reports,
    ] = await Promise.all([
      this.consentModel.findAll({ where: { player_id: { [Op.in]: pids } }, order: [['created_at', 'ASC']] }),
      this.enrolmentModel.findAll({
        where: { player_id: { [Op.in]: pids } },
        include: [{ model: Batch, as: 'batches', attributes: ['title', 'sport_code'] }],
      }),
      this.bookingModel.findAll({ where: { player_id: { [Op.in]: pids } } }),
      this.paymentModel.findAll({
        where: { payer_user_id: id },
        include: [
          { model: Refund, as: 'refunds', separate: true },
          { model: Invoice, as: 'invoices' },
        ],
      }),
      this.attendanceModel.findAll({
        where: { player_id: { [Op.in]: pids } },
        include: [{ model: Session, as: 'sessions', attributes: ['starts_at', 'sport_code'] }],
      }),
      this.assessmentModel.findAll({
        where: { player_id: { [Op.in]: pids } },
        include: [{ model: AssessmentScore, as: 'assessment_scores', separate: true }],
      }),
      this.reviewModel.findAll({ where: { author_user_id: id } }),
      this.chatMessageModel.findAll({ where: { sender_user_id: id }, order: [['created_at', 'ASC']] }),
      this.notificationModel.findAll({ where: { user_id: id }, order: [['created_at', 'DESC']], limit: 500 }),
      this.notificationPrefModel.findAll({ where: { user_id: id } }),
      this.reportModel.findAll({ where: { reporter_user_id: id } }),
    ]);
    const d = (x: Date | null) => (x ? x.toISOString() : null);
    return {
      exportedAt: this.clock.now().toISOString(),
      account: {
        id: u.id,
        phone: u.phone_e164,
        name: u.name,
        email: u.email,
        language: u.language,
        city: u.cities?.name ?? null,
        roles: u.user_roles.map((r) => r.role),
        whatsappOptIn: u.whatsapp_opt_in,
        kycStatus: u.kyc_status,
        createdAt: d(u.created_at),
      },
      players: players.map((p) => ({
        id: p.id,
        isSelf: p.is_self,
        firstName: p.first_name,
        lastName: p.last_name,
        dob: p.dob.toISOString().slice(0, 10),
        gender: p.gender,
        heightCm: p.height_cm,
        weightKg: p.weight_kg,
        sports: p.player_sports.map((s) => ({ sportCode: s.sport_code, level: s.level, attributes: s.attributes })),
      })),
      consents: consents.map((c) => ({
        playerId: c.player_id,
        type: c.type,
        granted: c.granted,
        textVersion: c.text_version,
        method: c.method,
        at: d(c.created_at),
      })),
      enrolments: enrolments.map((e) => ({
        id: e.id,
        playerId: e.player_id,
        batch: e.batches.title,
        sportCode: e.batches.sport_code,
        status: e.status,
        plan: e.plan,
        cycleStart: e.cycle_start?.toISOString().slice(0, 10) ?? null,
        cycleEnd: e.cycle_end?.toISOString().slice(0, 10) ?? null,
      })),
      bookings: bookings.map((b) => ({
        id: b.id,
        playerId: b.player_id,
        type: b.type,
        status: b.status,
        createdAt: d(b.created_at),
      })),
      payments: payments.map((p) => ({
        id: p.id,
        amountPaise: p.amount_paise,
        status: p.status,
        purpose: p.purpose,
        capturedAt: d(p.captured_at),
        invoiceNumbers: p.invoices ? [p.invoices.number] : [],
        refundsPaise: p.refunds.filter((r) => r.status === 'PROCESSED').map((r) => r.approved_paise),
      })),
      attendance: attendance.map((a) => ({
        playerId: a.player_id,
        status: a.status,
        sportCode: a.sessions.sport_code,
        sessionStart: d(a.sessions.starts_at),
      })),
      assessments: assessments.map((a) => ({
        playerId: a.player_id,
        sportCode: a.sport_code,
        month: a.period_month.toISOString().slice(0, 10),
        note: a.note,
        scores: a.assessment_scores.map((s) => ({ skillCode: s.skill_code, score: s.score })),
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        stars: r.stars,
        tags: r.tags,
        body: r.body,
        createdAt: d(r.created_at),
      })),
      chatMessages: messages.map((m) => ({ threadId: m.thread_id, body: m.body, createdAt: d(m.created_at) })),
      notifications: notifications.map((n) => ({
        event: n.event,
        title: n.title,
        body: n.body,
        createdAt: d(n.created_at),
      })),
      notificationPrefs: prefs.map((p) => ({ category: p.category, enabled: p.enabled })),
      reports: reports.map((r) => ({
        targetType: r.target_type,
        reason: r.reason,
        status: r.status,
        createdAt: d(r.created_at),
      })),
    };
  }

  // ---------- effects ----------
  /** Stop everything that touches the person or their children: AutoPay, running enrolments (end at cycle end), open requests, coach listings. */
  private async stopActivity(playerIds: string[], now: Date) {
    const enr = await this.enrolmentModel.findAll({
      where: {
        player_id: { [Op.in]: playerIds },
        status: { [Op.in]: ['ACTIVE', 'RENEWAL_DUE', 'PENDING_PAYMENT', 'WAITLISTED', 'OFFERED'] },
      },
    });
    for (const e of enr) {
      if (e.autopay_mandate_id) await this.gateway.cancelMandate(e.autopay_mandate_id).catch(() => undefined);
      if (['ACTIVE', 'RENEWAL_DUE'].includes(e.status))
        await this.enrolmentModel.update(
          { ends_at_cycle_end: true, autopay_mandate_id: null, updated_at: now },
          { where: { id: e.id } },
        );
      else
        await this.enrolmentModel.update(
          { status: 'CANCELLED', waitlist_position: null, updated_at: now },
          { where: { id: e.id } },
        );
    }
    await this.bookingModel.update(
      { status: 'CANCELLED_BY_STUDENT' },
      { where: { player_id: { [Op.in]: playerIds }, status: 'HELD' } },
    );
    return enr.length;
  }

  async onDeletionRequested(userId: string) {
    const now = this.clock.now();
    const players = await this.playerModel.findAll({ attributes: ['id'], where: { owner_user_id: userId } });
    await this.stopActivity(
      players.map((p) => p.id),
      now,
    );
    const coach = await this.coachModel.findOne({ where: { user_id: userId } });
    if (coach)
      await this.coachSportModel.update({ status: 'SUSPENDED' }, { where: { coach_id: coach.id, status: 'VERIFIED' } }); // off search and leaderboards
    await this.deviceModel.destroy({ where: { user_id: userId } });
  }

  /** BR-40: DATA_PROCESSING withdrawn -> running enrolments end at cycle end; child data deleted after 30 days (see purgeDue). */
  async onConsentWithdrawn(playerId: string) {
    const now = this.clock.now();
    await this.stopActivity([playerId], now);
    await this.auditLogModel.create({
      actor_user_id: null,
      action: 'CHILD_DELETION_SCHEDULED',
      entity_type: 'player',
      entity_id: playerId,
      after: { purgeAfterDays: PURGE_AFTER_DAYS } as any,
      created_at: now,
    });
  }

  // ---------- purge job (daily) ----------
  async purgeDue(opts: { userId?: string; playerId?: string } = {}) {
    const now = this.clock.now();
    const cutoff = new Date(now.getTime() - PURGE_AFTER_DAYS * DAY);
    let accounts = 0;
    let children = 0;
    // children whose DATA_PROCESSING consent is still withdrawn 30 days after the withdrawal
    const sched = opts.userId
      ? []
      : await this.auditLogModel.findAll({
          where: {
            action: 'CHILD_DELETION_SCHEDULED',
            created_at: { [Op.lte]: cutoff },
            ...(opts.playerId ? { entity_id: opts.playerId } : {}),
          },
        });
    for (const s of sched) {
      const p = await this.playerModel.findOne({ where: { id: s.entity_id } });
      if (!p || p.deleted_at) continue;
      const latest = await this.consentModel.findOne({
        where: { player_id: p.id, type: 'DATA_PROCESSING' },
        order: [['created_at', 'DESC']],
      });
      if (latest?.granted) continue; // re-granted since
      await this.purgePlayer(p.id, now);
      children++;
    }
    const users = opts.playerId
      ? []
      : await this.userModel.findAll({
          where: {
            deleted_at: { [Op.lte]: cutoff },
            [Op.not]: { phone_e164: { [Op.like]: `${'X'}%` } },
            ...(opts.userId ? { id: opts.userId } : {}),
          },
        });
    for (const u of users) {
      children += await this.purgeUser(u.id, now);
      accounts++;
    }
    // D-207: a teen whose parent revoked consent is purged like a deleted account after 30 days
    const revoked = opts.playerId
      ? []
      : await this.parentLinkModel.findAll({
          where: {
            status: 'REVOKED',
            revoked_at: { [Op.lte]: cutoff },
            ...(opts.userId ? { teen_user_id: opts.userId } : {}),
          },
        });
    for (const l of revoked) {
      const t = await this.userModel.findOne({ where: { id: l.teen_user_id } });
      if (!t || t.phone_e164.startsWith('X')) continue;
      children += await this.purgeUser(t.id, now);
      accounts++;
    }
    return { accounts, children };
  }

  private async purgePlayer(playerId: string, now: Date) {
    await this.sequelize.transaction(async (tx) => {
      const assessed = await this.assessmentModel.findAll({
        attributes: ['id'],
        where: { player_id: playerId },
        transaction: tx,
      });
      await this.assessmentScoreModel.destroy({
        where: { assessment_id: { [Op.in]: assessed.map((a) => a.id) } },
        transaction: tx,
      });
      await this.assessmentModel.destroy({ where: { player_id: playerId }, transaction: tx });
      await this.playerBadgeModel.destroy({ where: { player_id: playerId }, transaction: tx });
      await this.playerRatingModel.destroy({ where: { player_id: playerId }, transaction: tx });
      await this.playerSportModel.destroy({ where: { player_id: playerId }, transaction: tx });
      // attendance rows stay for the coach's session records but no longer point to a named person
      await this.playerModel.update(
        {
          first_name: 'Deleted',
          last_name: 'Player',
          avatar_key: null,
          height_cm: null,
          weight_kg: null,
          deleted_at: now,
          updated_at: now,
        },
        { where: { id: playerId }, transaction: tx },
      );
      await this.auditLogModel.create(
        { actor_user_id: null, action: 'PLAYER_PURGED', entity_type: 'player', entity_id: playerId, created_at: now },
        { transaction: tx },
      );
    });
  }

  private async purgeUser(userId: string, now: Date): Promise<number> {
    const players = await this.playerModel.findAll({
      attributes: ['id'],
      where: { owner_user_id: userId, deleted_at: null },
    });
    for (const p of players) await this.purgePlayer(p.id, now);
    const coach = await this.coachModel.findOne({ where: { user_id: userId } });
    await this.sequelize.transaction(async (tx) => {
      if (coach)
        await this.coachModel.update(
          {
            display_name: 'Former coach',
            bio: null,
            photo_key: null,
            gstin: null,
            payout_ref: null,
            payout_masked: null,
            payout_verified: false,
          },
          { where: { id: coach.id }, transaction: tx },
        );
      await this.chatMessageModel.update(
        { body: '[message deleted]', image_key: null },
        { where: { sender_user_id: userId }, transaction: tx },
      );
      await this.deviceModel.destroy({ where: { user_id: userId }, transaction: tx });
      await this.notificationModel.destroy({ where: { user_id: userId }, transaction: tx });
      await this.notificationPrefModel.destroy({ where: { user_id: userId }, transaction: tx });
      await this.refreshTokenModel.destroy({ where: { user_id: userId }, transaction: tx });
      await this.uploadModel.destroy({ where: { owner_user_id: userId }, transaction: tx });
      // invoices and payments stay (tax law); the account itself loses every identifier
      await this.userModel.update(
        {
          phone_e164: `X${userId.replace(/-/g, '').slice(0, 14)}`,
          name: null,
          email: null,
          avatar_key: null,
          kyc_ref: null,
          whatsapp_opt_in: false,
          updated_at: now,
        },
        { where: { id: userId }, transaction: tx },
      );
      await this.auditLogModel.create(
        { actor_user_id: null, action: 'ACCOUNT_PURGED', entity_type: 'user', entity_id: userId, created_at: now },
        { transaction: tx },
      );
    });
    return players.length;
  }
}
