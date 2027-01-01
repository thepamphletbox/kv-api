import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Booking } from './booking.model';
import { Enrolment } from './enrolment.model';
import { Player } from './player.model';
import { Session } from './session.model';

@Table({ tableName: 'session_participants', timestamps: false })
export class SessionParticipant extends Model<
  InferAttributes<SessionParticipant>,
  InferCreationAttributes<SessionParticipant>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare session_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare enrolment_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare booking_id: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_trial: CreationOptional<boolean>;

  @BelongsTo(() => Booking, { foreignKey: 'booking_id' })
  declare bookings: NonAttribute<Booking | null>;

  @BelongsTo(() => Enrolment, { foreignKey: 'enrolment_id' })
  declare enrolments: NonAttribute<Enrolment | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Session, { foreignKey: 'session_id' })
  declare sessions: NonAttribute<Session>;
}
