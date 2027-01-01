import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { PlaySession } from './play-session.model';
import { User } from './user.model';

@Table({ tableName: 'session_members', timestamps: false })
export class SessionMember extends Model<InferAttributes<SessionMember>, InferCreationAttributes<SessionMember>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare session_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'MEMBER' })
  declare role: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'INVITED' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => PlaySession, { foreignKey: 'session_id' })
  declare play_sessions: NonAttribute<PlaySession>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;
}
