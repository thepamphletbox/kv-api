import { CreationOptional, InferAttributes, InferCreationAttributes } from 'sequelize';
import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'parent_links', timestamps: false })
export class ParentLink extends Model<InferAttributes<ParentLink>, InferCreationAttributes<ParentLink>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare teen_user_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare parent_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare status: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare consent_version: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare revoked_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare ended_at: Date | null;
}
