import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Academy } from './academy.model';
import { Batch } from './batch.model';
import { City } from './city.model';
import { CoachTimeOff } from './coach-time-off.model';
import { Coach } from './coach.model';
import { Session } from './session.model';
import { Slot } from './slot.model';
import { VenueSport } from './venue-sport.model';

@Table({ tableName: 'venues', timestamps: false })
export class Venue extends Model<InferAttributes<Venue>, InferCreationAttributes<Venue>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare owner_coach_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare academy_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare address: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare area: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare city_id: string;

  @Column({ type: DataType.STRING(6), allowNull: true })
  declare pincode: string | null;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: false })
  declare lat: number;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: false })
  declare lng: number;

  @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
  declare facilities: CreationOptional<string[]>;

  @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
  declare photo_keys: CreationOptional<string[]>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => Batch, { foreignKey: 'venue_id' })
  declare batches: NonAttribute<Batch[]>;

  @HasMany(() => CoachTimeOff, { foreignKey: 'venue_id' })
  declare coach_time_off: NonAttribute<CoachTimeOff[]>;

  @HasMany(() => Session, { foreignKey: 'venue_id' })
  declare sessions: NonAttribute<Session[]>;

  @HasMany(() => Slot, { foreignKey: 'venue_id' })
  declare slots: NonAttribute<Slot[]>;

  @HasMany(() => VenueSport, { foreignKey: 'venue_id' })
  declare venue_sports: NonAttribute<VenueSport[]>;

  @BelongsTo(() => Academy, { foreignKey: 'academy_id' })
  declare academies: NonAttribute<Academy | null>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City>;

  @BelongsTo(() => Coach, { foreignKey: 'owner_coach_id' })
  declare coaches: NonAttribute<Coach | null>;
}
