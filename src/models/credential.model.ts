import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Coach } from './coach.model';
import { CREDENTIAL_TYPE, CredentialType } from './enums';
import { Sport } from './sport.model';

@Table({ tableName: 'credentials', timestamps: false })
export class Credential extends Model<InferAttributes<Credential>, InferCreationAttributes<Credential>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_code: string | null;

  @Column({ type: DataType.ENUM(...CREDENTIAL_TYPE), allowNull: false })
  declare type: CredentialType;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare issuer: string | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare year: number | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare file_key: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare verified: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport | null>;
}
