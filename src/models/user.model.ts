import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, HasOne, Model, Table } from 'sequelize-typescript';
import { AcademyInvite } from './academy-invite.model';
import { Academy } from './academy.model';
import { Attendance } from './attendance.model';
import { Booking } from './booking.model';
import { ChatMessage } from './chat-message.model';
import { ChatThread } from './chat-thread.model';
import { City } from './city.model';
import { Coach } from './coach.model';
import { CompetitionEntry } from './competition-entry.model';
import { Competition } from './competition.model';
import { Consent } from './consent.model';
import { ContactRequest } from './contact-request.model';
import { Device } from './device.model';
import { Enrolment } from './enrolment.model';
import { KYC_STATUS, KycStatus, ROLE_TYPE, RoleType } from './enums';
import { Favourite } from './favourite.model';
import { Follow } from './follow.model';
import { MatchConfirmation } from './match-confirmation.model';
import { MatchSidePlayer } from './match-side-player.model';
import { MatchTimeout } from './match-timeout.model';
import { Match } from './match.model';
import { NotificationPref } from './notification-pref.model';
import { Notification } from './notification.model';
import { Payment } from './payment.model';
import { PlaySession } from './play-session.model';
import { Player } from './player.model';
import { RallyAuditLog } from './rally-audit-log.model';
import { RallyEvent } from './rally-event.model';
import { RallyTouch } from './rally-touch.model';
import { RefreshToken } from './refresh-token.model';
import { Refund } from './refund.model';
import { Report } from './report.model';
import { Review } from './review.model';
import { SelectorProfile } from './selector-profile.model';
import { SessionMember } from './session-member.model';
import { Shortlist } from './shortlist.model';
import { SportRequest } from './sport-request.model';
import { Team } from './team.model';
import { Upload } from './upload.model';
import { UserRole } from './user-role.model';
import { UserSport } from './user-sport.model';

@Table({ tableName: 'users', timestamps: false })
export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.STRING(16), allowNull: false })
  declare phone_e164: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare name: string | null;

  @Column({ type: DataType.CITEXT, allowNull: true })
  declare email: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare avatar_key: string | null;

  @Column({ type: DataType.STRING(5), allowNull: false, defaultValue: 'en' })
  declare language: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.ENUM(...ROLE_TYPE), allowNull: true })
  declare last_active_role: RoleType | null;

  @Column({ type: DataType.ENUM(...KYC_STATUS), allowNull: false, defaultValue: 'NOT_STARTED' })
  declare kyc_status: CreationOptional<KycStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare kyc_ref: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare whatsapp_opt_in: CreationOptional<boolean>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_suspended: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare deleted_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.DECIMAL(5, 2), allowNull: true })
  declare lat: number | null;

  @Column({ type: DataType.DECIMAL(5, 2), allowNull: true })
  declare lng: number | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare player_only: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'ADULT' })
  declare age_status: CreationOptional<string>;

  @Column({ type: DataType.BOOLEAN, allowNull: true })
  declare age_declared_adult: boolean | null;

  @HasMany(() => Academy, { foreignKey: 'admin_user_id' })
  declare academies: NonAttribute<Academy[]>;

  @HasMany(() => AcademyInvite, { foreignKey: 'invited_by_user_id' })
  declare academy_invites_sent: NonAttribute<AcademyInvite[]>;

  @HasMany(() => Attendance, { foreignKey: 'marked_by_user_id' })
  declare attendance: NonAttribute<Attendance[]>;

  @HasMany(() => Booking, { foreignKey: 'booked_by_user_id' })
  declare bookings: NonAttribute<Booking[]>;

  @HasMany(() => ChatMessage, { foreignKey: 'sender_user_id' })
  declare chat_messages: NonAttribute<ChatMessage[]>;

  @HasMany(() => ChatThread, { foreignKey: 'blocked_by_user_id' })
  declare chat_threads_as_blocked_by_user: NonAttribute<ChatThread[]>;

  @HasMany(() => ChatThread, { foreignKey: 'member_user_id' })
  declare chat_threads_as_member_user: NonAttribute<ChatThread[]>;

  @HasMany(() => ChatThread, { foreignKey: 'started_by_user_id' })
  declare chat_threads_as_started_by_user: NonAttribute<ChatThread[]>;

  @HasOne(() => Coach, { foreignKey: 'user_id' })
  declare coaches: NonAttribute<Coach | null>;

  @HasMany(() => CompetitionEntry, { foreignKey: 'created_by_user_id' })
  declare competition_entries: NonAttribute<CompetitionEntry[]>;

  @HasMany(() => Competition, { foreignKey: 'organiser_user_id' })
  declare competitions: NonAttribute<Competition[]>;

  @HasMany(() => Consent, { foreignKey: 'parent_user_id' })
  declare consents: NonAttribute<Consent[]>;

  @HasMany(() => ContactRequest, { foreignKey: 'decided_by' })
  declare contact_requests_as_decided_by_user: NonAttribute<ContactRequest[]>;

  @HasMany(() => ContactRequest, { foreignKey: 'selector_user_id' })
  declare contact_requests_as_selector_user: NonAttribute<ContactRequest[]>;

  @HasMany(() => Device, { foreignKey: 'user_id' })
  declare devices: NonAttribute<Device[]>;

  @HasMany(() => Enrolment, { foreignKey: 'enrolled_by_user_id' })
  declare enrolments: NonAttribute<Enrolment[]>;

  @HasMany(() => Favourite, { foreignKey: 'user_id' })
  declare favourites: NonAttribute<Favourite[]>;

  @HasMany(() => Follow, { foreignKey: 'user_id' })
  declare follows: NonAttribute<Follow[]>;

  @HasMany(() => MatchConfirmation, { foreignKey: 'user_id' })
  declare match_confirmations: NonAttribute<MatchConfirmation[]>;

  @HasMany(() => MatchSidePlayer, { foreignKey: 'parent_user_id' })
  declare match_side_players: NonAttribute<MatchSidePlayer[]>;

  @HasMany(() => MatchTimeout, { foreignKey: 'created_by' })
  declare match_timeouts: NonAttribute<MatchTimeout[]>;

  @HasMany(() => Match, { foreignKey: 'created_by_user_id' })
  declare matches_as_created_by_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'disputed_by_user_id' })
  declare matches_as_disputed_by_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'pending_scorer_by' })
  declare matches_as_pending_scorer_by_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'pending_scorer_user_id' })
  declare matches_as_pending_scorer_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'resolved_by_user_id' })
  declare matches_as_resolved_by_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'scorer_user_id' })
  declare matches_as_scorer_user: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'submitted_by_user_id' })
  declare matches_as_submitted_by_user: NonAttribute<Match[]>;

  @HasMany(() => NotificationPref, { foreignKey: 'user_id' })
  declare notification_prefs: NonAttribute<NotificationPref[]>;

  @HasMany(() => Notification, { foreignKey: 'user_id' })
  declare notifications: NonAttribute<Notification[]>;

  @HasMany(() => Payment, { foreignKey: 'payer_user_id' })
  declare payments: NonAttribute<Payment[]>;

  @HasMany(() => PlaySession, { foreignKey: 'creator_id' })
  declare play_sessions: NonAttribute<PlaySession[]>;

  @HasMany(() => Player, { foreignKey: 'owner_user_id' })
  declare players: NonAttribute<Player[]>;

  @HasMany(() => RallyAuditLog, { foreignKey: 'actor_id' })
  declare rally_audit_log: NonAttribute<RallyAuditLog[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'created_by' })
  declare rally_events: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyTouch, { foreignKey: 'created_by' })
  declare rally_touches: NonAttribute<RallyTouch[]>;

  @HasMany(() => RefreshToken, { foreignKey: 'user_id' })
  declare refresh_tokens: NonAttribute<RefreshToken[]>;

  @HasMany(() => Refund, { foreignKey: 'requested_by_user_id' })
  declare refunds: NonAttribute<Refund[]>;

  @HasMany(() => Report, { foreignKey: 'reporter_user_id' })
  declare reports: NonAttribute<Report[]>;

  @HasMany(() => Review, { foreignKey: 'author_user_id' })
  declare reviews: NonAttribute<Review[]>;

  @HasOne(() => SelectorProfile, { foreignKey: 'user_id' })
  declare selector_profiles_as_user: NonAttribute<SelectorProfile | null>;

  @HasMany(() => SelectorProfile, { foreignKey: 'verified_by' })
  declare selector_profiles_as_verified_by_user: NonAttribute<SelectorProfile[]>;

  @HasMany(() => SessionMember, { foreignKey: 'user_id' })
  declare session_members: NonAttribute<SessionMember[]>;

  @HasMany(() => Shortlist, { foreignKey: 'selector_user_id' })
  declare shortlists: NonAttribute<Shortlist[]>;

  @HasMany(() => SportRequest, { foreignKey: 'user_id' })
  declare sport_requests: NonAttribute<SportRequest[]>;

  @HasMany(() => Team, { foreignKey: 'owner_user_id' })
  declare teams: NonAttribute<Team[]>;

  @HasMany(() => Upload, { foreignKey: 'owner_user_id' })
  declare uploads: NonAttribute<Upload[]>;

  @HasMany(() => UserRole, { foreignKey: 'user_id' })
  declare user_roles: NonAttribute<UserRole[]>;

  @HasMany(() => UserSport, { foreignKey: 'user_id' })
  declare user_sports: NonAttribute<UserSport[]>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;
}
