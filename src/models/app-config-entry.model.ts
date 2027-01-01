import { CreationOptional, InferAttributes, InferCreationAttributes } from 'sequelize';
import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'app_config', timestamps: false })
export class AppConfigEntry extends Model<InferAttributes<AppConfigEntry>, InferCreationAttributes<AppConfigEntry>> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare key: string;

  @Column({ type: DataType.JSONB, allowNull: false })
  declare value: any;

  @Column({ type: DataType.UUID, allowNull: true })
  declare updated_by: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;
}
