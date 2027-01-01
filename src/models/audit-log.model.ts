import { CreationOptional, InferAttributes, InferCreationAttributes } from 'sequelize';
import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'audit_log', timestamps: false })
export class AuditLog extends Model<InferAttributes<AuditLog>, InferCreationAttributes<AuditLog>> {
  @Column({ type: DataType.BIGINT, primaryKey: true, autoIncrement: true })
  declare id: CreationOptional<number>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare actor_user_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare action: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare entity_type: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare entity_id: string;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare before: any | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare after: any | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;
}
