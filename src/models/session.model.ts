import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Attendance } from './attendance.model';
import { Batch } from './batch.model';
import { Booking } from './booking.model';
import { Coach } from './coach.model';
import { SESSION_KIND, SESSION_STATUS, SessionKind, SessionStatus } from './enums';
import { SessionParticipant } from './session-participant.model';
import { Sport } from './sport.model';
import { Venue } from './venue.model';

@Table({ tableName: 'sessions', timestamps: false })
export class Session extends Model<InferAttributes<Session>, InferCreationAttributes<Session>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.ENUM(...SESSION_KIND), allowNull: false })
  declare kind: SessionKind;

  @Column({ type: DataType.UUID, allowNull: true })
  declare batch_id: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare venue_id: string;

  @Column({ type: DataType.DATE, allowNull: false })
  declare starts_at: Date;

  @Column({ type: DataType.DATE, allowNull: false })
  declare ends_at: Date;

  @Column({ type: DataType.ENUM(...SESSION_STATUS), allowNull: false, defaultValue: 'SCHEDULED' })
  declare status: CreationOptional<SessionStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare cancel_reason: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => Attendance, { foreignKey: 'session_id' })
  declare attendance: NonAttribute<Attendance[]>;

  @HasMany(() => Booking, { foreignKey: 'session_id' })
  declare bookings: NonAttribute<Booking[]>;

  @HasMany(() => SessionParticipant, { foreignKey: 'session_id' })
  declare session_participants: NonAttribute<SessionParticipant[]>;

  @BelongsTo(() => Batch, { foreignKey: 'batch_id' })
  declare batches: NonAttribute<Batch | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => Venue, { foreignKey: 'venue_id' })
  declare venues: NonAttribute<Venue>;
}
