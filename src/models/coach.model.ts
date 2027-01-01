import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Academy } from './academy.model';
import { Assessment } from './assessment.model';
import { Batch } from './batch.model';
import { Booking } from './booking.model';
import { ChatThread } from './chat-thread.model';
import { CoachScore } from './coach-score.model';
import { CoachSport } from './coach-sport.model';
import { CoachTimeOff } from './coach-time-off.model';
import { Credential } from './credential.model';
import { Favourite } from './favourite.model';
import { Payment } from './payment.model';
import { Payout } from './payout.model';
import { Review } from './review.model';
import { Session } from './session.model';
import { Slot } from './slot.model';
import { User } from './user.model';
import { Venue } from './venue.model';

@Table({ tableName: 'coaches', timestamps: false })
export class Coach extends Model<InferAttributes<Coach>, InferCreationAttributes<Coach>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare display_name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare bio: string | null;

  @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
  declare languages: CreationOptional<string[]>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare photo_key: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare police_verified: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare first_verified_at: Date | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare academy_id: string | null;

  @Column({ type: DataType.STRING(15), allowNull: true })
  declare gstin: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare payout_method: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare payout_masked: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare payout_ref: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare payout_verified: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @HasMany(() => Assessment, { foreignKey: 'coach_id' })
  declare assessments: NonAttribute<Assessment[]>;

  @HasMany(() => Batch, { foreignKey: 'coach_id' })
  declare batches: NonAttribute<Batch[]>;

  @HasMany(() => Booking, { foreignKey: 'coach_id' })
  declare bookings: NonAttribute<Booking[]>;

  @HasMany(() => ChatThread, { foreignKey: 'coach_id' })
  declare chat_threads: NonAttribute<ChatThread[]>;

  @HasMany(() => CoachScore, { foreignKey: 'coach_id' })
  declare coach_scores: NonAttribute<CoachScore[]>;

  @HasMany(() => CoachSport, { foreignKey: 'coach_id' })
  declare coach_sports: NonAttribute<CoachSport[]>;

  @HasMany(() => CoachTimeOff, { foreignKey: 'coach_id' })
  declare coach_time_off: NonAttribute<CoachTimeOff[]>;

  @BelongsTo(() => Academy, { foreignKey: 'academy_id' })
  declare academies: NonAttribute<Academy | null>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;

  @HasMany(() => Credential, { foreignKey: 'coach_id' })
  declare credentials: NonAttribute<Credential[]>;

  @HasMany(() => Favourite, { foreignKey: 'coach_id' })
  declare favourites: NonAttribute<Favourite[]>;

  @HasMany(() => Payment, { foreignKey: 'coach_id' })
  declare payments: NonAttribute<Payment[]>;

  @HasMany(() => Payout, { foreignKey: 'coach_id' })
  declare payouts: NonAttribute<Payout[]>;

  @HasMany(() => Review, { foreignKey: 'coach_id' })
  declare reviews: NonAttribute<Review[]>;

  @HasMany(() => Session, { foreignKey: 'coach_id' })
  declare sessions: NonAttribute<Session[]>;

  @HasMany(() => Slot, { foreignKey: 'coach_id' })
  declare slots: NonAttribute<Slot[]>;

  @HasMany(() => Venue, { foreignKey: 'owner_coach_id' })
  declare venues: NonAttribute<Venue[]>;
}
