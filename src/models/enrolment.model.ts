import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { Batch } from './batch.model';
import { ENROLMENT_STATUS, EnrolmentStatus } from './enums';
import { Payment } from './payment.model';
import { Player } from './player.model';
import { Review } from './review.model';
import { SessionParticipant } from './session-participant.model';
import { User } from './user.model';

@Table({ tableName: 'enrolments', timestamps: false })
export class Enrolment extends Model<InferAttributes<Enrolment>, InferCreationAttributes<Enrolment>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare batch_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare enrolled_by_user_id: string;

  @Column({ type: DataType.ENUM(...ENROLMENT_STATUS), allowNull: false })
  declare status: EnrolmentStatus;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare plan: string;

  @Column({ type: DATE_UTC, allowNull: true })
  declare cycle_start: Date | null;

  @Column({ type: DATE_UTC, allowNull: true })
  declare cycle_end: Date | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare sessions_remaining: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare waitlist_position: number | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare offer_expires_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare hold_expires_at: Date | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare autopay_mandate_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare ends_at_cycle_end: CreationOptional<boolean>;

  @BelongsTo(() => Batch, { foreignKey: 'batch_id' })
  declare batches: NonAttribute<Batch>;

  @BelongsTo(() => User, { foreignKey: 'enrolled_by_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @HasMany(() => Payment, { foreignKey: 'enrolment_id' })
  declare payments: NonAttribute<Payment[]>;

  @HasMany(() => Review, { foreignKey: 'enrolment_id' })
  declare reviews: NonAttribute<Review[]>;

  @HasMany(() => SessionParticipant, { foreignKey: 'enrolment_id' })
  declare session_participants: NonAttribute<SessionParticipant[]>;
}
