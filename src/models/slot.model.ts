import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Booking } from './booking.model';
import { Coach } from './coach.model';
import { SLOT_STATUS, SlotStatus } from './enums';
import { Sport } from './sport.model';
import { Venue } from './venue.model';

@Table({ tableName: 'slots', timestamps: false })
export class Slot extends Model<InferAttributes<Slot>, InferCreationAttributes<Slot>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare venue_id: string;

  @Column({ type: DataType.DATE, allowNull: false })
  declare starts_at: Date;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare duration_min: number;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare buffer_min: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare price_paise: number;

  @Column({ type: DataType.ENUM(...SLOT_STATUS), allowNull: false, defaultValue: 'OPEN' })
  declare status: CreationOptional<SlotStatus>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare repeat_group_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare block_reason: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => Booking, { foreignKey: 'slot_id' })
  declare bookings: NonAttribute<Booking[]>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => Venue, { foreignKey: 'venue_id' })
  declare venues: NonAttribute<Venue>;
}
