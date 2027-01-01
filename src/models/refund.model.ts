import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { REFUND_STATUS, RefundStatus } from './enums';
import { Payment } from './payment.model';
import { User } from './user.model';

@Table({ tableName: 'refunds', timestamps: false })
export class Refund extends Model<InferAttributes<Refund>, InferCreationAttributes<Refund>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare payment_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare requested_by_user_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare computed_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare approved_paise: number | null;

  @Column({ type: DataType.ENUM(...REFUND_STATUS), allowNull: false, defaultValue: 'REQUESTED' })
  declare status: CreationOptional<RefundStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare reason: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare decision_note: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare gateway_refund_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @BelongsTo(() => Payment, { foreignKey: 'payment_id' })
  declare payments: NonAttribute<Payment>;

  @BelongsTo(() => User, { foreignKey: 'requested_by_user_id' })
  declare users: NonAttribute<User | null>;
}
