import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { ATTENDANCE_SOURCE, ATTENDANCE_STATUS, AttendanceSource, AttendanceStatus } from './enums';
import { Player } from './player.model';
import { Session } from './session.model';
import { User } from './user.model';

@Table({ tableName: 'attendance', timestamps: false })
export class Attendance extends Model<InferAttributes<Attendance>, InferCreationAttributes<Attendance>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare session_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.ENUM(...ATTENDANCE_STATUS), allowNull: false })
  declare status: AttendanceStatus;

  @Column({ type: DataType.ENUM(...ATTENDANCE_SOURCE), allowNull: false })
  declare source: AttendanceSource;

  @Column({ type: DataType.UUID, allowNull: true })
  declare marked_by_user_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare marked_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'marked_by_user_id' })
  declare users: NonAttribute<User | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Session, { foreignKey: 'session_id' })
  declare sessions: NonAttribute<Session>;
}
