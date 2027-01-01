import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { Player } from './player.model';

@Table({ tableName: 'match_awards', timestamps: false })
export class MatchAward extends Model<InferAttributes<MatchAward>, InferCreationAttributes<MatchAward>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare award: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.DECIMAL(8, 3), allowNull: false })
  declare score: number;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;
}
