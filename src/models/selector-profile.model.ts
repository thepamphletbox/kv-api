import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { User } from './user.model';

@Table({ tableName: 'selector_profiles', timestamps: false })
export class SelectorProfile extends Model<InferAttributes<SelectorProfile>, InferCreationAttributes<SelectorProfile>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare org_name: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'PENDING' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare verified_by: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare verified_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare user: NonAttribute<User>;

  @BelongsTo(() => User, { foreignKey: 'verified_by' })
  declare verified_by_user: NonAttribute<User | null>;
}
