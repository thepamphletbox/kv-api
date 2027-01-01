import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';

@Table({ tableName: 'match_games', timestamps: false })
export class MatchGame extends Model<InferAttributes<MatchGame>, InferCreationAttributes<MatchGame>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare game_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 0 })
  declare side1_points: CreationOptional<number>;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 0 })
  declare side2_points: CreationOptional<number>;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare winner_side: number | null;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;
}
