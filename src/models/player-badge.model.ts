import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Badge } from './badge.model';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'player_badges', timestamps: false })
export class PlayerBadge extends Model<InferAttributes<PlayerBadge>, InferCreationAttributes<PlayerBadge>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare badge_code: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_code: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare awarded_at: CreationOptional<Date>;

  @BelongsTo(() => Badge, { foreignKey: 'badge_code', targetKey: 'code' })
  declare badges: NonAttribute<Badge>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport | null>;
}
