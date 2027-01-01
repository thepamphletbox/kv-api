import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { AssessmentScore } from './assessment-score.model';
import { Batch } from './batch.model';
import { Coach } from './coach.model';
import { Player } from './player.model';
import { Sport } from './sport.model';

@Table({ tableName: 'assessments', timestamps: false })
export class Assessment extends Model<InferAttributes<Assessment>, InferCreationAttributes<Assessment>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare batch_id: string | null;

  @Column({ type: DATE_UTC, allowNull: false })
  declare period_month: Date;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare note: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @HasMany(() => AssessmentScore, { foreignKey: 'assessment_id' })
  declare assessment_scores: NonAttribute<AssessmentScore[]>;

  @BelongsTo(() => Batch, { foreignKey: 'batch_id' })
  declare batches: NonAttribute<Batch | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
