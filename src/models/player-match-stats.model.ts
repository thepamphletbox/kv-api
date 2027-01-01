import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { Player } from './player.model';

@Table({ tableName: 'player_match_stats', timestamps: false })
export class PlayerMatchStats extends Model<
  InferAttributes<PlayerMatchStats>,
  InferCreationAttributes<PlayerMatchStats>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare match_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare won: boolean;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 0 })
  declare games_won: CreationOptional<number>;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 0 })
  declare games_lost: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare points_won: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare points_lost: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare winners: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare smashes: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare unforced_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare forced_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare service_faults: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare longest_streak: CreationOptional<number>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;
}
