import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { ROLE_TYPE, RoleType } from './enums';
import { User } from './user.model';

@Table({ tableName: 'user_roles', timestamps: false })
export class UserRole extends Model<InferAttributes<UserRole>, InferCreationAttributes<UserRole>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare user_id: string;

  @Column({ type: DataType.ENUM(...ROLE_TYPE), primaryKey: true })
  declare role: RoleType;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;
}
