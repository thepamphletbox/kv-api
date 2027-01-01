import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Academy } from './academy.model';
import { User } from './user.model';

@Table({ tableName: 'academy_invites', timestamps: false })
export class AcademyInvite extends Model<InferAttributes<AcademyInvite>, InferCreationAttributes<AcademyInvite>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare academy_id: string;

  @Column({ type: DataType.STRING(16), allowNull: false })
  declare phone_e164: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'PENDING' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: false })
  declare invited_by_user_id: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare decided_at: Date | null;

  @BelongsTo(() => Academy, { foreignKey: 'academy_id' })
  declare academies: NonAttribute<Academy>;

  @BelongsTo(() => User, { foreignKey: 'invited_by_user_id' })
  declare users: NonAttribute<User>;
}
