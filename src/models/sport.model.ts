import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Assessment } from './assessment.model';
import { Badge } from './badge.model';
import { Batch } from './batch.model';
import { Booking } from './booking.model';
import { ChatThread } from './chat-thread.model';
import { CoachScore } from './coach-score.model';
import { CoachSport } from './coach-sport.model';
import { Competition } from './competition.model';
import { Credential } from './credential.model';
import { LeaderboardSnapshot } from './leaderboard-snapshot.model';
import { Match } from './match.model';
import { PlaySession } from './play-session.model';
import { PlayerBadge } from './player-badge.model';
import { PlayerCareerStats } from './player-career-stats.model';
import { PlayerRating } from './player-rating.model';
import { PlayerSport } from './player-sport.model';
import { RatingHistory } from './rating-history.model';
import { Review } from './review.model';
import { Session } from './session.model';
import { Slot } from './slot.model';
import { SportCityOverride } from './sport-city-override.model';
import { SportRequest } from './sport-request.model';
import { SportSkill } from './sport-skill.model';
import { Team } from './team.model';
import { UserSport } from './user-sport.model';
import { VenueSport } from './venue-sport.model';

@Table({ tableName: 'sports', timestamps: false })
export class Sport extends Model<InferAttributes<Sport>, InferCreationAttributes<Sport>> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare code: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare name_hi: string | null;

  @Column({ type: DataType.STRING(3), allowNull: false })
  declare abbr: string;

  @Column({ type: DataType.CHAR(7), allowNull: false })
  declare color: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare sort_order: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare enabled: CreationOptional<boolean>;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare venue_types: CreationOptional<any>;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare attributes: CreationOptional<any>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare scoring_enabled: CreationOptional<boolean>;

  @HasMany(() => Assessment, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare assessments: NonAttribute<Assessment[]>;

  @HasMany(() => Badge, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare badges: NonAttribute<Badge[]>;

  @HasMany(() => Batch, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare batches: NonAttribute<Batch[]>;

  @HasMany(() => Booking, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare bookings: NonAttribute<Booking[]>;

  @HasMany(() => ChatThread, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare chat_threads: NonAttribute<ChatThread[]>;

  @HasMany(() => CoachScore, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare coach_scores: NonAttribute<CoachScore[]>;

  @HasMany(() => CoachSport, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare coach_sports: NonAttribute<CoachSport[]>;

  @HasMany(() => Competition, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare competitions: NonAttribute<Competition[]>;

  @HasMany(() => Credential, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare credentials: NonAttribute<Credential[]>;

  @HasMany(() => LeaderboardSnapshot, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare leaderboard_snapshots: NonAttribute<LeaderboardSnapshot[]>;

  @HasMany(() => Match, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare matches: NonAttribute<Match[]>;

  @HasMany(() => PlaySession, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare play_sessions: NonAttribute<PlaySession[]>;

  @HasMany(() => PlayerBadge, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare player_badges: NonAttribute<PlayerBadge[]>;

  @HasMany(() => PlayerCareerStats, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare player_career_stats: NonAttribute<PlayerCareerStats[]>;

  @HasMany(() => PlayerRating, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare player_ratings: NonAttribute<PlayerRating[]>;

  @HasMany(() => PlayerSport, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare player_sports: NonAttribute<PlayerSport[]>;

  @HasMany(() => RatingHistory, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare rating_history: NonAttribute<RatingHistory[]>;

  @HasMany(() => Review, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare reviews: NonAttribute<Review[]>;

  @HasMany(() => Session, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare sessions: NonAttribute<Session[]>;

  @HasMany(() => Slot, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare slots: NonAttribute<Slot[]>;

  @HasMany(() => SportCityOverride, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare sport_city_overrides: NonAttribute<SportCityOverride[]>;

  @HasMany(() => SportRequest, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare sport_requests: NonAttribute<SportRequest[]>;

  @HasMany(() => SportSkill, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare sport_skills: NonAttribute<SportSkill[]>;

  @HasMany(() => Team, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare teams: NonAttribute<Team[]>;

  @HasMany(() => UserSport, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare user_sports: NonAttribute<UserSport[]>;

  @HasMany(() => VenueSport, { foreignKey: 'sport_code', sourceKey: 'code' })
  declare venue_sports: NonAttribute<VenueSport[]>;
}
