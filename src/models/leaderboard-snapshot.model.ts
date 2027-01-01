import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { LEADERBOARD_TYPE, LeaderboardType, SCOPE_TYPE, ScopeType } from './enums';
import { Sport } from './sport.model';

@Table({ tableName: 'leaderboard_snapshots', timestamps: false })
export class LeaderboardSnapshot extends Model<
  InferAttributes<LeaderboardSnapshot>,
  InferCreationAttributes<LeaderboardSnapshot>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.ENUM(...LEADERBOARD_TYPE), allowNull: false })
  declare type: LeaderboardType;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.ENUM(...SCOPE_TYPE), allowNull: false })
  declare scope: ScopeType;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare scope_value: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'ALL' })
  declare segment: CreationOptional<string>;

  @Column({ type: DataType.DATE, allowNull: false })
  declare taken_at: Date;

  @Column({ type: DataType.JSONB, allowNull: false })
  declare entries: any;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
