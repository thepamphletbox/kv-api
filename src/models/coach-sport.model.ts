import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Coach } from './coach.model';
import { VERIFICATION_STATUS, VerificationStatus } from './enums';
import { Sport } from './sport.model';

@Table({ tableName: 'coach_sports', timestamps: false })
export class CoachSport extends Model<InferAttributes<CoachSport>, InferCreationAttributes<CoachSport>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare years_coaching: number;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare playing_level: string | null;

  @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
  declare specialisations: CreationOptional<string[]>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare headline: string | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare min_age: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare max_age: number | null;

  @Column({ type: DataType.ENUM(...VERIFICATION_STATUS), allowNull: false, defaultValue: 'DRAFT' })
  declare status: CreationOptional<VerificationStatus>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare rejection_reason: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare verified_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
