import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { PG_ENUM } from '../database/column-types';
import { NotifChannel } from './enums';
import { User } from './user.model';

@Table({ tableName: 'notifications', timestamps: false })
export class Notification extends Model<InferAttributes<Notification>, InferCreationAttributes<Notification>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare event: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare body: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare deep_link: string | null;

  @Column({ type: DataType.ARRAY(PG_ENUM('notif_channel')), allowNull: false })
  declare channels: NotifChannel[];

  @Column({ type: DataType.DATE, allowNull: true })
  declare read_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;
}
