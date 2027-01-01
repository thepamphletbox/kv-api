import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { ShortlistPlayer } from './shortlist-player.model';
import { User } from './user.model';

@Table({ tableName: 'shortlists', timestamps: false })
export class Shortlist extends Model<InferAttributes<Shortlist>, InferCreationAttributes<Shortlist>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare selector_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare note: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => ShortlistPlayer, { foreignKey: 'shortlist_id' })
  declare shortlist_players: NonAttribute<ShortlistPlayer[]>;

  @BelongsTo(() => User, { foreignKey: 'selector_user_id' })
  declare users: NonAttribute<User>;
}
