import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { Assessment } from './assessment.model';
import { BatchSchedule } from './batch-schedule.model';
import { Coach } from './coach.model';
import { Enrolment } from './enrolment.model';
import {
  BATCH_GENDER,
  BATCH_STATUS,
  BatchGender,
  BatchStatus,
  FEE_TYPE,
  FeeType,
  LEVEL_TYPE,
  LevelType,
} from './enums';
import { Favourite } from './favourite.model';
import { Session } from './session.model';
import { Sport } from './sport.model';
import { Venue } from './venue.model';

@Table({ tableName: 'batches', timestamps: false })
export class Batch extends Model<InferAttributes<Batch>, InferCreationAttributes<Batch>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare venue_id: string;

  @Column({ type: DataType.STRING(40), allowNull: false })
  declare title: string;

  @Column({ type: DataType.ENUM(...LEVEL_TYPE), allowNull: false })
  declare level: LevelType;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare min_age: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare max_age: number;

  @Column({ type: DataType.ENUM(...BATCH_GENDER), allowNull: false, defaultValue: 'OPEN' })
  declare gender: CreationOptional<BatchGender>;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare capacity: number;

  @Column({ type: DataType.ENUM(...FEE_TYPE), allowNull: false })
  declare fee_type: FeeType;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare fee_paise: number;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare package_sessions: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare package_valid_days: number | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare quarterly_enabled: CreationOptional<boolean>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare quarterly_discount_pct: CreationOptional<number>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare trial_allowed: CreationOptional<boolean>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare trial_fee_paise: CreationOptional<number>;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare custom_skills: CreationOptional<any>;

  @Column({ type: DATE_UTC, allowNull: false })
  declare start_date: Date;

  @Column({ type: DATE_UTC, allowNull: true })
  declare end_date: Date | null;

  @Column({ type: DataType.ENUM(...BATCH_STATUS), allowNull: false, defaultValue: 'DRAFT' })
  declare status: CreationOptional<BatchStatus>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @HasMany(() => Assessment, { foreignKey: 'batch_id' })
  declare assessments: NonAttribute<Assessment[]>;

  @HasMany(() => BatchSchedule, { foreignKey: 'batch_id' })
  declare batch_schedule: NonAttribute<BatchSchedule[]>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => Venue, { foreignKey: 'venue_id' })
  declare venues: NonAttribute<Venue>;

  @HasMany(() => Enrolment, { foreignKey: 'batch_id' })
  declare enrolments: NonAttribute<Enrolment[]>;

  @HasMany(() => Favourite, { foreignKey: 'seat_alert_batch_id' })
  declare favourites: NonAttribute<Favourite[]>;

  @HasMany(() => Session, { foreignKey: 'batch_id' })
  declare sessions: NonAttribute<Session[]>;
}
