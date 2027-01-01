import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, HasOne, Model, Table } from 'sequelize-typescript';
import { Booking } from './booking.model';
import { Coach } from './coach.model';
import { Enrolment } from './enrolment.model';
import { PAYMENT_PURPOSE, PAYMENT_STATUS, PaymentPurpose, PaymentStatus } from './enums';
import { Invoice } from './invoice.model';
import { Refund } from './refund.model';
import { User } from './user.model';

@Table({ tableName: 'payments', timestamps: false })
export class Payment extends Model<InferAttributes<Payment>, InferCreationAttributes<Payment>> {
  @Column({ type: DataType.UUID, allowNull: true })
  declare on_behalf_of_user_id: string | null;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare payer_user_id: string;

  @Column({ type: DataType.ENUM(...PAYMENT_PURPOSE), allowNull: false })
  declare purpose: PaymentPurpose;

  @Column({ type: DataType.UUID, allowNull: true })
  declare enrolment_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare booking_id: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare amount_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare commission_paise: CreationOptional<number>;

  @Column({ type: DataType.ENUM(...PAYMENT_STATUS), allowNull: false, defaultValue: 'CREATED' })
  declare status: CreationOptional<PaymentStatus>;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare gateway: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare gateway_order_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare gateway_payment_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare method: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare failure_reason: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare idempotency_key: string;

  @Column({ type: DataType.DATE, allowNull: true })
  declare captured_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare autopay_requested: CreationOptional<boolean>;

  @HasOne(() => Invoice, { foreignKey: 'payment_id' })
  declare invoices: NonAttribute<Invoice | null>;

  @BelongsTo(() => Booking, { foreignKey: 'booking_id' })
  declare bookings: NonAttribute<Booking | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Enrolment, { foreignKey: 'enrolment_id' })
  declare enrolments: NonAttribute<Enrolment | null>;

  @BelongsTo(() => User, { foreignKey: 'payer_user_id' })
  declare users: NonAttribute<User>;

  @HasMany(() => Refund, { foreignKey: 'payment_id' })
  declare refunds: NonAttribute<Refund[]>;
}
