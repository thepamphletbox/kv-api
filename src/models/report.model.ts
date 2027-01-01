import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { REPORT_STATUS, ReportStatus } from './enums';
import { User } from './user.model';

@Table({ tableName: 'reports', timestamps: false })
export class Report extends Model<InferAttributes<Report>, InferCreationAttributes<Report>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare reporter_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare target_type: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare target_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare reason: string;

  @Column({ type: DataType.ENUM(...REPORT_STATUS), allowNull: false, defaultValue: 'OPEN' })
  declare status: CreationOptional<ReportStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare resolution_note: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'reporter_user_id' })
  declare users: NonAttribute<User>;
}
