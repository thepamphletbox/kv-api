import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { Team } from './team.model';

@Table({ tableName: 'match_sides', timestamps: false })
export class MatchSide extends Model<InferAttributes<MatchSide>, InferCreationAttributes<MatchSide>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 0 })
  declare games_won: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare points_won: CreationOptional<number>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare team_name: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare team_id: string | null;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Team, { foreignKey: 'team_id' })
  declare teams: NonAttribute<Team | null>;
}
