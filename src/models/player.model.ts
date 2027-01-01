import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { Assessment } from './assessment.model';
import { Attendance } from './attendance.model';
import { Booking } from './booking.model';
import { City } from './city.model';
import { CompetitionEntryPlayer } from './competition-entry-player.model';
import { Consent } from './consent.model';
import { ContactRequest } from './contact-request.model';
import { Enrolment } from './enrolment.model';
import { GENDER_TYPE, GenderType } from './enums';
import { MatchAward } from './match-award.model';
import { MatchConfirmation } from './match-confirmation.model';
import { MatchSidePlayer } from './match-side-player.model';
import { Match } from './match.model';
import { PlayerBadge } from './player-badge.model';
import { PlayerCareerStats } from './player-career-stats.model';
import { PlayerMatchStats } from './player-match-stats.model';
import { PlayerRating } from './player-rating.model';
import { PlayerSport } from './player-sport.model';
import { RallyEvent } from './rally-event.model';
import { RatingHistory } from './rating-history.model';
import { Review } from './review.model';
import { SessionParticipant } from './session-participant.model';
import { ShortlistPlayer } from './shortlist-player.model';
import { TeamMember } from './team-member.model';
import { User } from './user.model';
import { VbMatchStats } from './vb-match-stats.model';

@Table({ tableName: 'players', timestamps: false })
export class Player extends Model<InferAttributes<Player>, InferCreationAttributes<Player>> {
  @Column({ type: DataType.UUID, allowNull: true })
  declare user_id: string | null;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare owner_user_id: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare is_self: boolean;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare first_name: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare last_name: string;

  @Column({ type: DATE_UTC, allowNull: false })
  declare dob: Date;

  @Column({ type: DataType.ENUM(...GENDER_TYPE), allowNull: false })
  declare gender: GenderType;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare avatar_key: string | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare height_cm: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare weight_kg: number | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare deleted_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @HasMany(() => VbMatchStats, { foreignKey: 'player_id' })
  declare vb_match_stats: NonAttribute<VbMatchStats[]>;

  @HasMany(() => MatchAward, { foreignKey: 'player_id' })
  declare match_awards: NonAttribute<MatchAward[]>;

  @HasMany(() => Assessment, { foreignKey: 'player_id' })
  declare assessments: NonAttribute<Assessment[]>;

  @HasMany(() => Attendance, { foreignKey: 'player_id' })
  declare attendance: NonAttribute<Attendance[]>;

  @HasMany(() => Booking, { foreignKey: 'player_id' })
  declare bookings: NonAttribute<Booking[]>;

  @HasMany(() => CompetitionEntryPlayer, { foreignKey: 'player_id' })
  declare competition_entry_players: NonAttribute<CompetitionEntryPlayer[]>;

  @HasMany(() => Consent, { foreignKey: 'player_id' })
  declare consents: NonAttribute<Consent[]>;

  @HasMany(() => ContactRequest, { foreignKey: 'player_id' })
  declare contact_requests: NonAttribute<ContactRequest[]>;

  @HasMany(() => Enrolment, { foreignKey: 'player_id' })
  declare enrolments: NonAttribute<Enrolment[]>;

  @HasMany(() => MatchConfirmation, { foreignKey: 'player_id' })
  declare match_confirmations: NonAttribute<MatchConfirmation[]>;

  @HasMany(() => MatchSidePlayer, { foreignKey: 'player_id' })
  declare match_side_players: NonAttribute<MatchSidePlayer[]>;

  @HasMany(() => Match, { foreignKey: 'player_of_match_id' })
  declare matches: NonAttribute<Match[]>;

  @HasMany(() => PlayerBadge, { foreignKey: 'player_id' })
  declare player_badges: NonAttribute<PlayerBadge[]>;

  @HasMany(() => PlayerCareerStats, { foreignKey: 'player_id' })
  declare player_career_stats: NonAttribute<PlayerCareerStats[]>;

  @HasMany(() => PlayerMatchStats, { foreignKey: 'player_id' })
  declare player_match_stats: NonAttribute<PlayerMatchStats[]>;

  @HasMany(() => PlayerRating, { foreignKey: 'player_id' })
  declare player_ratings: NonAttribute<PlayerRating[]>;

  @HasMany(() => PlayerSport, { foreignKey: 'player_id' })
  declare player_sports: NonAttribute<PlayerSport[]>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;

  @BelongsTo(() => User, { foreignKey: 'owner_user_id' })
  declare users: NonAttribute<User>;

  @HasMany(() => RallyEvent, { foreignKey: 'actor_player_id' })
  declare rally_events_as_actor_player: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'assist_player_id' })
  declare rally_events_as_assist_player: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'dig_player_id' })
  declare rally_events_as_dig_player: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'last_hitter_player_id' })
  declare rally_events_as_last_hitter_player: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'server_player_id' })
  declare rally_events_as_server_player: NonAttribute<RallyEvent[]>;

  @HasMany(() => RatingHistory, { foreignKey: 'player_id' })
  declare rating_history: NonAttribute<RatingHistory[]>;

  @HasMany(() => Review, { foreignKey: 'player_id' })
  declare reviews: NonAttribute<Review[]>;

  @HasMany(() => SessionParticipant, { foreignKey: 'player_id' })
  declare session_participants: NonAttribute<SessionParticipant[]>;

  @HasMany(() => ShortlistPlayer, { foreignKey: 'player_id' })
  declare shortlist_players: NonAttribute<ShortlistPlayer[]>;

  @HasMany(() => TeamMember, { foreignKey: 'player_id' })
  declare team_members: NonAttribute<TeamMember[]>;
}
