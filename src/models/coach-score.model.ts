import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Coach } from './coach.model';
import { Sport } from './sport.model';

@Table({ tableName: 'coach_scores', timestamps: false })
export class CoachScore extends Model<InferAttributes<CoachScore>, InferCreationAttributes<CoachScore>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare score: number;

  @Column({ type: DataType.DECIMAL(5, 4), allowNull: false })
  declare r_reviews: number;

  @Column({ type: DataType.DECIMAL(5, 4), allowNull: false })
  declare r_retention: number;

  @Column({ type: DataType.DECIMAL(5, 4), allowNull: false })
  declare r_improvement: number;

  @Column({ type: DataType.DECIMAL(5, 4), allowNull: false })
  declare r_verification: number;

  @Column({ type: DataType.DECIMAL(5, 4), allowNull: false })
  declare r_responsiveness: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare review_count: number;

  @Column({ type: DataType.DECIMAL(3, 2), allowNull: true })
  declare review_avg: number | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare active_students: number;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare retention_pct: number | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare computed_at: CreationOptional<Date>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
