import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { User } from './user.model';

@Table({ tableName: 'match_timeouts', timestamps: false })
export class MatchTimeout extends Model<InferAttributes<MatchTimeout>, InferCreationAttributes<MatchTimeout>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare set_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare score_side1: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare score_side2: number;

  @Column({ type: DataType.UUID, allowNull: false })
  declare created_by: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'created_by' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;
}
