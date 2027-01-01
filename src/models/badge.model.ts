import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { PlayerBadge } from './player-badge.model';
import { Sport } from './sport.model';

@Table({ tableName: 'badges', timestamps: false })
export class Badge extends Model<InferAttributes<Badge>, InferCreationAttributes<Badge>> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare code: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_code: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare label: string;

  @Column({ type: DataType.JSONB, allowNull: false })
  declare rule: any;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport | null>;

  @HasMany(() => PlayerBadge, { foreignKey: 'badge_code', sourceKey: 'code' })
  declare player_badges: NonAttribute<PlayerBadge[]>;
}
