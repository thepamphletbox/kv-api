import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { SessionMember } from './session-member.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'play_sessions', timestamps: false })
export class PlaySession extends Model<InferAttributes<PlaySession>, InferCreationAttributes<PlaySession>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare creator_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare venue: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare starts_at: Date | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'OPEN' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'PRIVATE' })
  declare visibility: CreationOptional<string>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => Match, { foreignKey: 'session_id' })
  declare matches: NonAttribute<Match[]>;

  @BelongsTo(() => User, { foreignKey: 'creator_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @HasMany(() => SessionMember, { foreignKey: 'session_id' })
  declare session_members: NonAttribute<SessionMember[]>;
}
