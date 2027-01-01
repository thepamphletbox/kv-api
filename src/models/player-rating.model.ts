import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'player_ratings', timestamps: false })
export class PlayerRating extends Model<InferAttributes<PlayerRating>, InferCreationAttributes<PlayerRating>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare rating: number | null;

  @Column({ type: DataType.DECIMAL(4, 2), allowNull: true })
  declare mean_skill: number | null;

  @Column({ type: DataType.DECIMAL(3, 2), allowNull: true })
  declare verified_factor: number | null;

  @Column({ type: DataType.DECIMAL(3, 2), allowNull: true })
  declare attendance_factor: number | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare computed_at: CreationOptional<Date>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
