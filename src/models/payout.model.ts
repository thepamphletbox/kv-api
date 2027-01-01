import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { Academy } from './academy.model';
import { Coach } from './coach.model';
import { PAYOUT_STATUS, PayoutStatus } from './enums';

@Table({ tableName: 'payouts', timestamps: false })
export class Payout extends Model<InferAttributes<Payout>, InferCreationAttributes<Payout>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare coach_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare academy_id: string | null;

  @Column({ type: DATE_UTC, allowNull: false })
  declare period_start: Date;

  @Column({ type: DATE_UTC, allowNull: false })
  declare period_end: Date;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare gross_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare commission_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare gst_on_commission_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare refunds_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare net_paise: number;

  @Column({ type: DataType.ENUM(...PAYOUT_STATUS), allowNull: false, defaultValue: 'PENDING' })
  declare status: CreationOptional<PayoutStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare gateway_payout_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare statement_key: string | null;

  @Column({ type: DATE_UTC, allowNull: false })
  declare scheduled_for: Date;

  @Column({ type: DataType.DATE, allowNull: true })
  declare paid_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Academy, { foreignKey: 'academy_id' })
  declare academies: NonAttribute<Academy | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach | null>;
}
