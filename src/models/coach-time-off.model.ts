import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Coach } from './coach.model';
import { Venue } from './venue.model';

@Table({ tableName: 'coach_time_off', timestamps: false })
export class CoachTimeOff extends Model<InferAttributes<CoachTimeOff>, InferCreationAttributes<CoachTimeOff>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare venue_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false })
  declare starts_at: Date;

  @Column({ type: DataType.DATE, allowNull: false })
  declare ends_at: Date;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare reason: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Venue, { foreignKey: 'venue_id' })
  declare venues: NonAttribute<Venue | null>;
}
