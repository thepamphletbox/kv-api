import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { User } from './user.model';

@Table({ tableName: 'uploads', timestamps: false })
export class Upload extends Model<InferAttributes<Upload>, InferCreationAttributes<Upload>> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare key: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare owner_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare purpose: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare content_type: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare size_bytes: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare scanned: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'owner_user_id' })
  declare users: NonAttribute<User>;
}
