import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Player } from './player.model';
import { User } from './user.model';

@Table({ tableName: 'contact_requests', timestamps: false })
export class ContactRequest extends Model<InferAttributes<ContactRequest>, InferCreationAttributes<ContactRequest>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare selector_user_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare message: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'PENDING' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare decided_by: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare decided_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'decided_by' })
  declare decided_by_user: NonAttribute<User | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => User, { foreignKey: 'selector_user_id' })
  declare selector_user: NonAttribute<User>;
}
