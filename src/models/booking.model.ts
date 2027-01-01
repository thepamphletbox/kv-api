import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Coach } from './coach.model';
import { BOOKING_STATUS, BOOKING_TYPE, BookingStatus, BookingType } from './enums';
import { Payment } from './payment.model';
import { Player } from './player.model';
import { Review } from './review.model';
import { SessionParticipant } from './session-participant.model';
import { Session } from './session.model';
import { Slot } from './slot.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'bookings', timestamps: false })
export class Booking extends Model<InferAttributes<Booking>, InferCreationAttributes<Booking>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.ENUM(...BOOKING_TYPE), allowNull: false })
  declare type: BookingType;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare booked_by_user_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare session_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare slot_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare price_paise: CreationOptional<number>;

  @Column({ type: DataType.ENUM(...BOOKING_STATUS), allowNull: false, defaultValue: 'HELD' })
  declare status: CreationOptional<BookingStatus>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare hold_expires_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'booked_by_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Session, { foreignKey: 'session_id' })
  declare sessions: NonAttribute<Session | null>;

  @BelongsTo(() => Slot, { foreignKey: 'slot_id' })
  declare slots: NonAttribute<Slot | null>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @HasMany(() => Payment, { foreignKey: 'booking_id' })
  declare payments: NonAttribute<Payment[]>;

  @HasMany(() => Review, { foreignKey: 'booking_id' })
  declare reviews: NonAttribute<Review[]>;

  @HasMany(() => SessionParticipant, { foreignKey: 'booking_id' })
  declare session_participants: NonAttribute<SessionParticipant[]>;
}
