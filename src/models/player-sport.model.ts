import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { LEVEL_TYPE, LevelType } from './enums';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'player_sports', timestamps: false })
export class PlayerSport extends Model<InferAttributes<PlayerSport>, InferCreationAttributes<PlayerSport>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.ENUM(...LEVEL_TYPE), allowNull: true })
  declare level: LevelType | null;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
  declare attributes: CreationOptional<any>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
