import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'player_career_stats', timestamps: false })
export class PlayerCareerStats extends Model<
  InferAttributes<PlayerCareerStats>,
  InferCreationAttributes<PlayerCareerStats>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare matches: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare wins: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare losses: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare games_for: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare games_against: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare points_for: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare points_against: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare smashes: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare unforced_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare service_faults: CreationOptional<number>;

  @Column({ type: DataType.DOUBLE, allowNull: false, defaultValue: 1000 })
  declare rating: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare rated_matches: CreationOptional<number>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
