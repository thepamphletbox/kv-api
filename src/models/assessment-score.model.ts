import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Assessment } from './assessment.model';

@Table({ tableName: 'assessment_scores', timestamps: false })
export class AssessmentScore extends Model<InferAttributes<AssessmentScore>, InferCreationAttributes<AssessmentScore>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare assessment_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare skill_code: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_custom: CreationOptional<boolean>;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare score: number;

  @BelongsTo(() => Assessment, { foreignKey: 'assessment_id' })
  declare assessments: NonAttribute<Assessment>;
}
