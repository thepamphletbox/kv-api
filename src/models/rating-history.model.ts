import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'rating_history', timestamps: false })
export class RatingHistory extends Model<InferAttributes<RatingHistory>, InferCreationAttributes<RatingHistory>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.DOUBLE, allowNull: false })
  declare rating_before: number;

  @Column({ type: DataType.DOUBLE, allowNull: false })
  declare rating_after: number;

  @Column({ type: DataType.DOUBLE, allowNull: false })
  declare delta: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare k: number;

  @Column({ type: DataType.DOUBLE, allowNull: false })
  declare expected: number;

  @Column({ type: DataType.DOUBLE, allowNull: false })
  declare margin_mult: number;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
