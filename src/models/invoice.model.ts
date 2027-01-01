import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Payment } from './payment.model';

@Table({ tableName: 'invoices', timestamps: false })
export class Invoice extends Model<InferAttributes<Invoice>, InferCreationAttributes<Invoice>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare payment_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare number: string;

  @Column({ type: DataType.STRING(15), allowNull: true })
  declare coach_gstin: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare amount_paise: number;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare pdf_key: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare issued_at: CreationOptional<Date>;

  @BelongsTo(() => Payment, { foreignKey: 'payment_id' })
  declare payments: NonAttribute<Payment>;
}
