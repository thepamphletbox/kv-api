import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Sport } from './sport.model';

@Table({ tableName: 'sport_skills', timestamps: false })
export class SportSkill extends Model<InferAttributes<SportSkill>, InferCreationAttributes<SportSkill>> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare code: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare label: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare label_hi: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare sort_order: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare optional: CreationOptional<boolean>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare active: CreationOptional<boolean>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
